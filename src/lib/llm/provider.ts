import { z } from "zod";
import { getConfig } from "@/lib/config";

export const SalesExtractionSchema = z.object({
  intent: z.enum(["new_enquiry", "provide_details", "sample_request", "negotiation", "order_confirm", "general"]),
  product_name: z.string().nullable(),
  quantity: z.number().int().positive().nullable(),
  specifications: z.string().nullable(),
  deadline: z.string().nullable(),
  delivery_location: z.string().nullable(),
  budget_inr: z.number().positive().nullable(),
  sample_requested: z.boolean(),
  missing_fields: z.array(z.string()),
  reply_message: z.string(),
});

export type SalesExtraction = z.infer<typeof SalesExtractionSchema>;

const PRODUCT_CATALOG_CONTEXT = `
Products manufactured by TeakCraft Modular Furniture Pvt. Ltd. (Pune):
1. Modular Teak Executive Workstation (SKU: TC-EXEC-DESK-01) — INR 14,500/unit, 18mm BWR Marine Ply, Burma Teak matte laminate, cable tray. Sample available.
2. Modular Conference Credenza (SKU: TC-CONF-CRED-02) — INR 16,200/unit, 18mm BWR Marine Ply, acoustic slatted fascia, SS 304 soft-close hinges. Sample available.
`;

export function deterministicExtractSalesIntent(
  message: string,
  existing?: {
    product_name?: string | null;
    quantity?: number | null;
    specifications?: string | null;
    deadline?: string | null;
    delivery_location?: string | null;
    budget_inr?: number | null;
  },
  appUrl = "http://localhost:3000"
): SalesExtraction {
  const lower = message.toLowerCase();

  const sampleRequested =
    /\b(sample|photo|photos|pic|pictures|catalogue|catalog|brochure|swatch)\b/i.test(message);
  const orderConfirm =
    /\b(confirm order|place the order|proceed with order|confirming|go ahead with order|lock the order)\b/i.test(
      message
    );
  const isNegotiation = /\b(discount|lower price|reduce|best rate|final price|budget)\b/i.test(message);

  // Quantity extraction (handles "35 Modular Teak Executive Workstations", "40x desks", "need 25 units")
  const qtyMatch =
    message.match(
      /\b(\d{1,4})\s*x?\s+(?:[a-z0-9-]+\s+){0,5}?(?:units?|pcs?|pieces?|nos?|workstations?|desks?|credenzas?|tables?|chairs?)\b/i
    ) ?? message.match(/\b(?:need|want|order|quote for|qty[:\s]*)\s*(\d{1,4})\b/i);
  const quantity = qtyMatch ? parseInt(qtyMatch[1], 10) : existing?.quantity ?? null;

  // Product detection
  let productName = existing?.product_name ?? null;
  if (/credenza|cabinet|storage/i.test(lower)) {
    productName = "Modular Conference Credenza";
  } else if (/workstation|desk|table|executive|teak/i.test(lower)) {
    productName = "Modular Teak Executive Workstation";
  }

  // Delivery location detection
  const cities = ["mumbai", "pune", "bengaluru", "bangalore", "delhi", "hyderabad", "nashik", "thane", "navi mumbai", "bandra", "andheri"];
  let deliveryLocation = existing?.delivery_location ?? null;
  for (const city of cities) {
    if (lower.includes(city)) {
      deliveryLocation = city
        .split(" ")
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");
      break;
    }
  }

  // Deadline detection
  let deadline = existing?.deadline ?? null;
  const isoMatch = message.match(/\b(202\d-\d{2}-\d{2})\b/);
  const daysMatch = message.match(/\bin\s+(\d{1,2})\s+days?\b/i);
  const weeksMatch = message.match(/\bin\s+(\d{1,2})\s+weeks?\b/i);
  if (isoMatch) {
    deadline = isoMatch[1];
  } else if (daysMatch) {
    const d = new Date();
    d.setDate(d.getDate() + parseInt(daysMatch[1], 10));
    deadline = d.toISOString().slice(0, 10);
  } else if (weeksMatch) {
    const d = new Date();
    d.setDate(d.getDate() + parseInt(weeksMatch[1], 10) * 7);
    deadline = d.toISOString().slice(0, 10);
  } else if (/next month/i.test(lower) && !deadline) {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    deadline = d.toISOString().slice(0, 10);
  }

  // Budget extraction (supports e.g. "5.5 lakh", "580000", "INR 4,50,000")
  let budgetInr = existing?.budget_inr ?? null;
  const lakhMatch = message.match(/(?:inr|rs\.?|₹)?\s*(\d+(?:\.\d+)?)\s*(?:lakh|lac)s?/i);
  const numBudgetMatch = message.match(/(?:budget|around|under|max)\s*(?:is|of)?\s*(?:inr|rs\.?|₹)?\s*([\d,]{5,9})/i);
  if (lakhMatch) {
    budgetInr = Math.round(parseFloat(lakhMatch[1]) * 100000);
  } else if (numBudgetMatch) {
    budgetInr = parseInt(numBudgetMatch[1].replace(/,/g, ""), 10);
  }

  // Specs
  const specsParts: string[] = [];
  if (existing?.specifications) specsParts.push(existing.specifications);
  if (/18\s*mm|bwr|marine/i.test(lower) && !existing?.specifications?.includes("18mm")) {
    specsParts.push("18mm BWR Marine Ply");
  }
  if (/teak|walnut|matte|laminate/i.test(lower) && !existing?.specifications?.includes("Laminate")) {
    specsParts.push("Burma Teak Matte Laminate");
  }
  if (/cable|grommet|pedestal/i.test(lower) && !existing?.specifications?.includes("cable")) {
    specsParts.push("Cable grommet & soft-close pedestal");
  }
  const specifications = specsParts.length > 0 ? specsParts.join(", ") : null;

  const missingFields: string[] = [];
  if (!productName) missingFields.push("product");
  if (!quantity) missingFields.push("quantity");
  if (!deliveryLocation) missingFields.push("delivery location");
  if (!deadline) missingFields.push("target delivery date");

  let intent: SalesExtraction["intent"] = "new_enquiry";
  if (orderConfirm) intent = "order_confirm";
  else if (sampleRequested) intent = "sample_request";
  else if (isNegotiation) intent = "negotiation";
  else if (existing?.product_name) intent = "provide_details";

  let reply = "";
  if (sampleRequested) {
    reply =
      `Sure! Here are our sample photos & spec sheet for ${productName ?? "our modular office furniture"}: ${appUrl}/samples. ` +
      `We can also courier a 18mm BWR ply + Burma Teak laminate swatch box to ${deliveryLocation ?? "your office"}. ` +
      (missingFields.length > 0
        ? `To prepare your formal quotation, could you confirm ${missingFields.join(" and ")}?`
        : "I've logged your sample request and scheduled a follow-up. Would you like our owner to send the formal quote?");
  } else if (orderConfirm) {
    reply =
      `Thank you! I've shared your confirmation request for ${quantity ?? ""} ${productName ?? "order"} with our owner Rajesh ji for final approval and production kickoff.`;
  } else if (missingFields.length > 0) {
    reply =
      `Namaste! Thank you for reaching out to TeakCraft Modular Furniture. ` +
      (productName ? `We'd be glad to quote for ${quantity ? `${quantity}x ` : ""}${productName}. ` : "") +
      `Could you please share your ${missingFields.join(", ")} so we can calculate exact costing and lead time?`;
  } else {
    reply =
      `Thank you! We have captured all details for ${quantity}x ${productName} to ${deliveryLocation} by ${deadline}. ` +
      `Our owner Rajesh ji is reviewing the formal quotation now and will confirm shortly.`;
  }

  return {
    intent,
    product_name: productName,
    quantity,
    specifications,
    deadline,
    delivery_location: deliveryLocation,
    budget_inr: budgetInr,
    sample_requested: sampleRequested,
    missing_fields: missingFields,
    reply_message: reply,
  };
}

async function callOpenAICompatibleJson(
  baseUrl: string,
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const res = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`LLM API error (${res.status}): ${errText}`);
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = json.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("Empty LLM response");
  }
  return content;
}

export async function extractSalesEnquiryWithLlm(
  message: string,
  existing?: {
    product_name?: string | null;
    quantity?: number | null;
    specifications?: string | null;
    deadline?: string | null;
    delivery_location?: string | null;
    budget_inr?: number | null;
  }
): Promise<{ extraction: SalesExtraction; providerUsed: string }> {
  const cfg = getConfig();
  const fallback = deterministicExtractSalesIntent(message, existing, cfg.appUrl);

  const systemPrompt = `You are the Sales Agent for TeakCraft Modular Furniture Pvt. Ltd., an Indian manufacturing MSME in Pune.
${PRODUCT_CATALOG_CONTEXT}
Extract structured fields from the customer's WhatsApp message and return ONLY valid JSON matching:
{
  "intent": "new_enquiry" | "provide_details" | "sample_request" | "negotiation" | "order_confirm" | "general",
  "product_name": string | null,
  "quantity": number | null,
  "specifications": string | null,
  "deadline": "YYYY-MM-DD" | null,
  "delivery_location": string | null,
  "budget_inr": number | null,
  "sample_requested": boolean,
  "missing_fields": string[],
  "reply_message": string
}
Keep reply_message warm, concise, WhatsApp-friendly (under 350 chars). If sample_requested is true, include ${cfg.appUrl}/samples.`;

  const userPrompt = `Existing enquiry context: ${JSON.stringify(existing ?? {})}
Latest customer WhatsApp message: "${message}"
Today's date: ${new Date().toISOString().slice(0, 10)}`;

  try {
    if (cfg.llm.provider === "groq" && cfg.llm.groqApiKey) {
      const raw = await callOpenAICompatibleJson(
        cfg.llm.groqBaseUrl,
        cfg.llm.groqApiKey,
        cfg.llm.model || "llama-3.3-70b-versatile",
        systemPrompt,
        userPrompt
      );
      const parsed = SalesExtractionSchema.parse(JSON.parse(raw));
      return { extraction: parsed, providerUsed: `groq:${cfg.llm.model}` };
    }

    if (cfg.llm.provider === "openai" && cfg.llm.openaiApiKey) {
      const raw = await callOpenAICompatibleJson(
        cfg.llm.openaiBaseUrl,
        cfg.llm.openaiApiKey,
        cfg.llm.model || "gpt-4o-mini",
        systemPrompt,
        userPrompt
      );
      const parsed = SalesExtractionSchema.parse(JSON.parse(raw));
      return { extraction: parsed, providerUsed: `openai:${cfg.llm.model}` };
    }
  } catch (err) {
    console.warn("LLM extraction fallback triggered:", err instanceof Error ? err.message : err);
  }

  return { extraction: fallback, providerUsed: "deterministic-mock" };
}
