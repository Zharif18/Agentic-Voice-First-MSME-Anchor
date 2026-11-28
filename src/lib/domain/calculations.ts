import crypto from "node:crypto";
import {
  GoodsReceiptItem,
  Invoice,
  NormalizedQuotationRow,
  PurchaseOrder,
  PurchaseOrderItem,
  Supplier,
  SupplierQuotation,
  SupplierScore,
} from "@/lib/types/domain";

export interface ShortageInput {
  requiredQty: number;
  onHandQty: number;
  reservedQty: number;
  incomingQty: number;
}

export interface ShortageResult {
  freeOnHandQty: number;
  availableToPromiseQty: number;
  reservableQty: number;
  shortageQty: number;
}

/**
 * Computes Available-to-Promise (ATP) and net material shortage.
 * Free on-hand = max(0, on_hand - reserved).
 * ATP = free on-hand + incoming scheduled POs.
 * Shortage = max(0, required - ATP).
 */
export function calculateMaterialShortage(input: ShortageInput): ShortageResult {
  const freeOnHandQty = Math.max(0, round2(input.onHandQty - input.reservedQty));
  const availableToPromiseQty = round2(freeOnHandQty + Math.max(0, input.incomingQty));
  const reservableQty = round2(Math.min(freeOnHandQty, Math.max(0, input.requiredQty)));
  const shortageQty = round2(Math.max(0, input.requiredQty - availableToPromiseQty));

  return {
    freeOnHandQty,
    availableToPromiseQty,
    reservableQty,
    shortageQty,
  };
}

export interface ScoringWeights {
  price: number;
  delivery: number;
  moq: number;
  reliability: number;
  distance: number;
  experience: number;
}

export const DEFAULT_SCORING_WEIGHTS: ScoringWeights = {
  price: 0.35,
  delivery: 0.25,
  moq: 0.1,
  reliability: 0.15,
  distance: 0.05,
  experience: 0.1,
};

/**
 * Normalizes supplier quotations across landed cost (subtotal + freight + GST),
 * effective unit cost for the required quantity, MOQ excess penalty, lead time,
 * distance, reliability, and past experience.
 */
export function normalizeSupplierQuotations(
  quotations: SupplierQuotation[],
  suppliers: Supplier[],
  requiredQty: number
): NormalizedQuotationRow[] {
  const supplierMap = new Map(suppliers.map((s) => [s.id, s]));
  const safeRequired = Math.max(1, requiredQty);

  return quotations.map((q) => {
    const supplier = supplierMap.get(q.supplier_id);
    const subtotal = round2(q.subtotal_inr);
    const freight = round2(q.freight_inr);
    const taxInr = q.tax_inr > 0 ? round2(q.tax_inr) : round2(((subtotal + freight) * q.tax_pct) / 100);
    const totalLanded = q.total_landed_inr > 0 ? round2(q.total_landed_inr) : round2(subtotal + freight + taxInr);
    const moqExcess = Math.max(0, round2(q.moq_units - safeRequired));
    const effectiveUnitCost = round2(totalLanded / safeRequired);

    return {
      quotation_id: q.id,
      supplier_id: q.supplier_id,
      supplier_name: supplier?.name ?? "Unknown Supplier",
      city: supplier?.city ?? "Unknown",
      distance_km: supplier?.distance_km ?? 50,
      subtotal_inr: subtotal,
      freight_inr: freight,
      tax_inr: taxInr,
      total_landed_inr: totalLanded,
      effective_unit_cost_inr: effectiveUnitCost,
      moq_units: q.moq_units,
      moq_excess_units: moqExcess,
      delivery_date: q.delivery_date,
      lead_time_days: q.lead_time_days,
      reliability_score: supplier?.reliability_score ?? 75,
      past_experience_score: supplier?.past_experience_score ?? 75,
      payment_terms: q.payment_terms ?? "Standard",
    };
  });
}

export function scoreAndRankSuppliers(
  businessId: string,
  comparisonId: string,
  rows: NormalizedQuotationRow[],
  requiredQty: number,
  weights: ScoringWeights = DEFAULT_SCORING_WEIGHTS
): SupplierScore[] {
  if (rows.length === 0) return [];

  const minLanded = Math.min(...rows.map((r) => r.total_landed_inr));
  const minLead = Math.min(...rows.map((r) => Math.max(1, r.lead_time_days)));
  const minDistance = Math.min(...rows.map((r) => Math.max(1, r.distance_km)));

  const scored = rows.map((row) => {
    const priceScore = clamp100((minLanded / Math.max(1, row.total_landed_inr)) * 100);
    const deliveryScore = clamp100((minLead / Math.max(1, row.lead_time_days)) * 100);
    const moqScore =
      row.moq_excess_units === 0
        ? 100
        : clamp100(100 - (row.moq_excess_units / Math.max(1, requiredQty)) * 120);
    const reliabilityScore = clamp100(row.reliability_score);
    const distanceScore = clamp100((minDistance / Math.max(1, row.distance_km)) * 100);
    const experienceScore = clamp100(row.past_experience_score);

    const totalWeighted = round2(
      priceScore * weights.price +
        deliveryScore * weights.delivery +
        moqScore * weights.moq +
        reliabilityScore * weights.reliability +
        distanceScore * weights.distance +
        experienceScore * weights.experience
    );

    const reasons: string[] = [];
    if (row.total_landed_inr === minLanded) reasons.push("Lowest landed cost");
    if (row.lead_time_days === minLead) reasons.push(`Fastest (${row.lead_time_days}d)`);
    if (row.moq_excess_units > 0) reasons.push(`MOQ excess +${row.moq_excess_units}`);
    if (row.reliability_score >= 90) reasons.push(`${row.reliability_score}% reliability`);

    return {
      id: crypto.randomUUID(),
      business_id: businessId,
      comparison_id: comparisonId,
      supplier_id: row.supplier_id,
      quotation_id: row.quotation_id,
      price_score: round2(priceScore),
      delivery_score: round2(deliveryScore),
      moq_score: round2(moqScore),
      reliability_score: round2(reliabilityScore),
      distance_score: round2(distanceScore),
      experience_score: round2(experienceScore),
      total_weighted_score: totalWeighted,
      rank: 0,
      rationale: reasons.join(" • ") || "Balanced quotation",
    };
  });

  scored.sort((a, b) => b.total_weighted_score - a.total_weighted_score);
  return scored.map((s, idx) => ({ ...s, rank: idx + 1 }));
}

export interface ThreeWayMatchResult {
  matchStatus: "full_match" | "tolerance_match" | "mismatch";
  poAmountInr: number;
  grnAcceptedValueInr: number;
  invoiceAmountInr: number;
  varianceInr: number;
  discrepancies: string[];
}

export function matchPoGrnInvoice(
  po: PurchaseOrder,
  poItems: PurchaseOrderItem[],
  grnItems: GoodsReceiptItem[],
  invoice: Invoice
): ThreeWayMatchResult {
  const poPriceMap = new Map(poItems.map((i) => [i.material_id, i.unit_price_inr]));
  const discrepancies: string[] = [];

  let grnAcceptedSubtotal = 0;
  for (const gi of grnItems) {
    const unitPrice = poPriceMap.get(gi.material_id) ?? 0;
    grnAcceptedSubtotal += gi.accepted_qty * unitPrice;
    if (gi.accepted_qty < gi.ordered_qty) {
      discrepancies.push(
        `Material ${gi.material_id}: accepted ${gi.accepted_qty} vs ordered ${gi.ordered_qty}`
      );
    }
    if (gi.rejected_qty > 0) {
      discrepancies.push(`Material ${gi.material_id}: ${gi.rejected_qty} units rejected in QC`);
    }
  }

  const taxRatio = po.subtotal_inr > 0 ? po.tax_inr / po.subtotal_inr : 0.18;
  const grnAcceptedValueInr = round2(grnAcceptedSubtotal * (1 + taxRatio) + po.freight_inr);
  const varianceInr = round2(invoice.total_inr - grnAcceptedValueInr);

  if (Math.abs(varianceInr) > 100) {
    discrepancies.push(
      `Invoice total INR ${invoice.total_inr.toFixed(2)} differs from GRN accepted value INR ${grnAcceptedValueInr.toFixed(2)}`
    );
  }

  let matchStatus: ThreeWayMatchResult["matchStatus"] = "full_match";
  if (discrepancies.length > 0 && Math.abs(varianceInr) <= Math.max(250, po.total_inr * 0.01)) {
    matchStatus = "tolerance_match";
  } else if (discrepancies.length > 0) {
    matchStatus = "mismatch";
  }

  return {
    matchStatus,
    poAmountInr: round2(po.total_inr),
    grnAcceptedValueInr,
    invoiceAmountInr: round2(invoice.total_inr),
    varianceInr,
    discrepancies,
  };
}

function clamp100(val: number): number {
  return Math.max(0, Math.min(100, val));
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}
