import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getConfig } from "@/lib/config";
import { submitSupplierQuotation } from "@/lib/agents/procurement-agent";
import { getState, updateRow } from "@/lib/db/store";
import { createServiceSupabaseClient } from "@/lib/db/supabase-client";

const QuoteSchema = z.object({
  unitPriceInr: z.coerce.number().positive(),
  freightInr: z.coerce.number().min(0).default(0),
  taxPct: z.coerce.number().min(0).max(28).default(18),
  moqUnits: z.coerce.number().positive(),
  leadTimeDays: z.coerce.number().int().positive().max(120),
  paymentTerms: z.string().optional(),
  notes: z.string().optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const state = await getState();
    const recipient = state.rfq_recipients.find((r) => r.secure_token === token);
    if (!recipient) {
      return NextResponse.json({ error: "Invalid quotation token" }, { status: 404 });
    }
    if (new Date(recipient.token_expires_at).getTime() < Date.now()) {
      return NextResponse.json({ error: "Quotation token expired" }, { status: 410 });
    }

    if (recipient.dispatch_status === "sent" || recipient.dispatch_status === "delivered") {
      await updateRow("rfq_recipients", recipient.id, { dispatch_status: "opened" });
    }

    const rfq = state.rfqs.find((r) => r.id === recipient.rfq_id)!;
    const supplier = state.suppliers.find((s) => s.id === recipient.supplier_id)!;
    const business = state.businesses.find((b) => b.id === rfq.business_id)!;
    const prItems = state.purchase_requisition_items.filter((i) => i.pr_id === rfq.pr_id);
    const items = prItems.map((pi) => {
      const mat = state.materials.find((m) => m.id === pi.material_id);
      return {
        materialId: pi.material_id,
        materialName: mat?.name ?? "Material",
        code: mat?.code ?? "",
        requiredQty: pi.shortage_qty,
        unit: pi.unit,
        gstRate: mat?.gst_rate ?? 18,
      };
    });
    const existingQuotation = state.supplier_quotations.find(
      (q) => q.rfq_recipient_id === recipient.id
    );

    return NextResponse.json({
      rfq: {
        id: rfq.id,
        rfq_number: rfq.rfq_number,
        title: rfq.title,
        delivery_city: rfq.delivery_city,
        quote_deadline: rfq.quote_deadline,
        notes: rfq.notes,
      },
      business: { name: business.name, city: business.city, gstin: business.gstin },
      supplier: {
        id: supplier.id,
        name: supplier.name,
        contact_person: supplier.contact_person,
        city: supplier.city,
      },
      items,
      existingQuotation: existingQuotation ?? null,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load RFQ" },
      { status: 500 }
    );
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const cfg = getConfig();
    const contentType = req.headers.get("content-type") ?? "";
    let rawFields: Record<string, unknown> = {};
    let attachmentUrl: string | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      for (const [key, value] of formData.entries()) {
        if (key === "attachment" && value instanceof File && value.size > 0) {
          const safeName = `${Date.now()}-${value.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
          const bytes = Buffer.from(await value.arrayBuffer());
          if (cfg.hasValidSupabase && !cfg.demoMode) {
            const supabase = createServiceSupabaseClient();
            const storagePath = `quotes/${token}/${safeName}`;
            const { error } = await supabase.storage
              .from(cfg.supabaseStorageBucket)
              .upload(storagePath, bytes, { contentType: value.type, upsert: true });
            if (!error) {
              attachmentUrl = storagePath;
            }
          } else {
            const uploadDir = path.join(process.cwd(), "public", "uploads");
            fs.mkdirSync(uploadDir, { recursive: true });
            fs.writeFileSync(path.join(uploadDir, safeName), bytes);
            attachmentUrl = `/uploads/${safeName}`;
          }
        } else if (typeof value === "string") {
          rawFields[key] = value;
        }
      }
    } else {
      rawFields = (await req.json()) as Record<string, unknown>;
    }

    const parsed = QuoteSchema.parse(rawFields);
    const result = await submitSupplierQuotation({
      token,
      unitPriceInr: parsed.unitPriceInr,
      freightInr: parsed.freightInr,
      taxPct: parsed.taxPct,
      moqUnits: parsed.moqUnits,
      leadTimeDays: parsed.leadTimeDays,
      paymentTerms: parsed.paymentTerms,
      notes: parsed.notes,
      attachmentUrl,
      submittedVia: "web_link",
    });

    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to submit quotation" },
      { status: 400 }
    );
  }
}
