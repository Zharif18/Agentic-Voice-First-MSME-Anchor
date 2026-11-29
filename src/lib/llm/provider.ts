import { z } from "zod";
import { getConfig } from "@/lib/config";
import {
  CustomerLanguage,
  detectCustomerLanguage,
  RequiredSalesField,
} from "@/lib/whatsapp/tamil-templates";

export const SalesExtractionSchema = z.object({
  intent: z.enum(["new_enquiry", "provide_details", "sample_request", "negotiation", "order_confirm", "general"]),
  product_name: z.string().nullable(),
  quantity: z.number().int().positive().nullable(),
  finish: z.string().nullable().optional(),
  specifications: z.string().nullable(),
  deadline: z.string().nullable(),
  delivery_location: z.string().nullable(),
  budget_inr: z.number().positive().nullable(),
  sample_requested: z.boolean(),
  missing_fields: z.array(z.string()),
  reply_message: z.string(),
});

export type SalesExtraction = z.infer<typeof SalesExtractionSchema> & {
  language: CustomerLanguage;
  missing_required: RequiredSalesField[];
};

const PRODUCT_CATALOG_CONTEXT = `
Products manufactured by TeakCraft Modular Furniture Pvt. Ltd. (Pune):
1. Modular Teak Executive Workstation (SKU: TC-EXEC-DESK-01) — INR 14,500/unit
2. Modular Conference Credenza (SKU: TC-CONF-CRED-02) — INR 16,200/unit
3. Acoustic 2-Seater Meeting Pod (SKU: TC-ACOUSTIC-POD-03) — INR 34,000/unit
4. 8-Seater Boardroom Conference Table (SKU: TC-BOARD-TBL-04) — INR 48,500/unit
5. 6-Door Office Storage Locker (SKU: TC-LOCKER-05) — INR 19,800/unit
6. Curved Teak Reception Counter (SKU: TC-RECEPT-06) — INR 38,000/unit
`;

export function computeMissingRequiredFields(fields: {
  quantity?: number | null;
  finish?: string | null;
  delivery_location?: string | null;
  deadline?: string | null;
}): RequiredSalesField[] {
  const missing: RequiredSalesField[] = [];
  if (!fields.quantity || fields.quantity <= 0) missing.push("quantity");
  if (!fields.finish) missing.push("finish");
  if (!fields.delivery_location) missing.push("city");
  if (!fields.deadline) missing.push("deadline");
  return missing;
}

export function deterministicExtractSalesIntent(
  message: string,
  existing?: {
    product_name?: string | null;
    quantity?: number | null;
    finish?: string | null;
    specifications?: string | null;
    deadline?: string | null;
    delivery_location?: string | null;
    budget_inr?: number | null;
  },
  appUrl = "http://localhost:3000"
): SalesExtraction {
  const lower = message.toLowerCase();
  const language = detectCustomerLanguage(message);

  const sampleRequested =
    /\b(sample|photo|photos|pic|pictures|image|images|reference|references|catalogue|catalog|brochure|swatch|padam)\b/i.test(
      message
    );
  const orderConfirm =
    /\b(confirm order|place the order|proceed with order|confirming|go ahead with order|lock the order)\b/i.test(
      message
    );
  const isNegotiation = /\b(discount|lower price|reduce|best rate|final price|budget)\b/i.test(message);

  const qtyMatch =
    message.match(
      /\b(\d{1,4})\s*x?\s+(?:[a-z0-9-]+\s+){0,5}?(?:units?|pcs?|pieces?|nos?|workstations?|desks?|credenzas?|tables?|chairs?|pods?|lockers?|counters?)\b/i
    ) ?? message.match(/\b(?:need|want|order|quote for|qty[:\s]*)\s*(\d{1,4})\b/i);
  const quantity = qtyMatch ? parseInt(qtyMatch[1], 10) : existing?.quantity ?? null;

  let productName = existing?.product_name ?? null;
  if (/pod|booth/i.test(lower)) {
    productName = "Acoustic 2-Seater Meeting Pod";
  } else if (/boardroom|8-seater|conference table/i.test(lower)) {
    productName = "8-Seater Boardroom Conference Table";
  } else if (/locker/i.test(lower)) {
    productName = "6-Door Office Storage Locker";
  } else if (/reception|counter/i.test(lower)) {
    productName = "Curved Teak Reception Counter";
  } else if (/credenza|cabinet|storage/i.test(lower)) {
    productName = "Modular Conference Credenza";
  } else if (/workstation|desk|table|executive|teak/i.test(lower)) {
    productName = "Modular Teak Executive Workstation";
  }

  // Finish extraction
  let finish = existing?.finish ?? null;
  if (/burma teak|teak matte/i.test(lower)) finish = "Burma Teak Matte";
  else if (/walnut/i.test(lower)) finish = "Smoked Walnut";
  else if (/frost white|white/i.test(lower)) finish = "Frost White & Teak";
  else if (/natural teak/i.test(lower)) finish = "Natural Teak";
  else if (/oak/i.test(lower)) finish = "European Oak";
  else if (/matte|laminate|gloss/i.test(lower)) finish = "Matte Laminate";

  // Delivery city extraction
  const cities = [
    "mumbai",
    "pune",
    "chennai",
    "coimbatore",
    "madurai",
    "bengaluru",
    "bangalore",
    "delhi",
    "hyderabad",
    "nashik",
    "thane",
    "navi mumbai",
    "bandra",
    "andheri",
    "trichy",
    "salem",
  ];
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

  // Deadline extraction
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

  let budgetInr = existing?.budget_inr ?? null;
  const lakhMatch = message.match(/(?:inr|rs\.?|₹)?\s*(\d+(?:\.\d+)?)\s*(?:lakh|lac)s?/i);
  const numBudgetMatch = message.match(/(?:budget|around|under|max)\s*(?:is|of)?\s*(?:inr|rs\.?|₹)?\s*([\d,]{5,9})/i);
  if (lakhMatch) {
    budgetInr = Math.round(parseFloat(lakhMatch[1]) * 100000);
  } else if (numBudgetMatch) {
    budgetInr = parseInt(numBudgetMatch[1].replace(/,/g, ""), 10);
  }

  const specsParts: string[] = [];
  if (existing?.specifications) specsParts.push(existing.specifications);
  if (/18\s*mm|bwr|marine/i.test(lower) && !existing?.specifications?.includes("18mm")) {
    specsParts.push("18mm BWR Marine Ply");
  }
  if (finish && !existing?.specifications?.includes(finish)) {
    specsParts.push(finish);
  }
  if (/cable|grommet|pedestal/i.test(lower) && !existing?.specifications?.includes("cable")) {
    specsParts.push("Cable grommet & soft-close pedestal");
  }
  const specifications = specsParts.length > 0 ? specsParts.join(", ") : existing?.specifications ?? null;

  const missingRequired = computeMissingRequiredFields({
    quantity,
    finish,
    delivery_location: deliveryLocation,
    deadline,
  });

  const missingFields: string[] = [];
  if (!productName) missingFields.push("product");
  for (const mf of missingRequired) {
    missingFields.push(mf === "city" ? "delivery location" : mf === "deadline" ? "target delivery date" : mf);
  }

  let intent: SalesExtraction["intent"] = "new_enquiry";
  if (orderConfirm) intent = "order_confirm";
  else if (sampleRequested) intent = "sample_request";
  else if (isNegotiation) intent = "negotiation";
  else if (existing?.product_name) intent = "provide_details";

  let reply = "";
  if (sampleRequested) {
    reply =
      `Sure! Here are our sample photos & spec sheet for ${productName ?? "our modular office furniture"}: ${appUrl}/samples. ` +
      (missingFields.length > 0
        ? `To prepare your formal quotation, could you confirm ${missingFields.join(", ")}?`
        : "I've sent the sample photos and marked your enquiry ready for owner follow-up.");
  } else if (orderConfirm) {
    reply = `Thank you! I've shared your confirmation request for ${quantity ?? ""} ${productName ?? "order"} with our owner for final approval and production kickoff.`;
  } else if (missingFields.length > 0) {
    reply =
      `Namaste! Thank you for reaching out to TeakCraft Modular Furniture. ` +
      (productName ? `We'd be glad to quote for ${quantity ? `${quantity}x ` : ""}${productName}. ` : "") +
      `Could you please share your ${missingFields.join(", ")} so we can calculate exact costing and lead time?`;
  } else {
    reply =
      `Thank you! We have captured all details for ${quantity}x ${productName} (${finish}) to ${deliveryLocation} by ${deadline}. ` +
      `Our owner is ready to follow up with your formal quotation.`;
  }

  return {
    intent,
    product_name: productName,
    quantity,
    finish,
    specifications,
    deadline,
    delivery_location: deliveryLocation,
    budget_inr: budgetInr,
    sample_requested: sampleRequested,
    missing_fields: missingFields,
    missing_required: missingRequired,
    language,
    reply_message: reply,
  };
}

export async function callOpenAICompatibleJson(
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
    finish?: string | null;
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
Extract structured fields from the customer's WhatsApp message (which may be in English, Tamil, or Tanglish) and return ONLY valid JSON matching:
{
  "intent": "new_enquiry" | "provide_details" | "sample_request" | "negotiation" | "order_confirm" | "general",
  "product_name": string | null,
  "quantity": number | null,
  "finish": string | null,
  "specifications": string | null,
  "deadline": "YYYY-MM-DD" | null,
  "delivery_location": string | null,
  "budget_inr": number | null,
  "sample_requested": boolean,
  "missing_fields": string[],
  "reply_message": string
}
Keep reply_message warm, concise, WhatsApp-friendly (under 350 chars).`;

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
      const mergedQty = parsed.quantity ?? existing?.quantity ?? null;
      const mergedFinish = parsed.finish ?? existing?.finish ?? fallback.finish ?? null;
      const mergedCity = parsed.delivery_location ?? existing?.delivery_location ?? fallback.delivery_location ?? null;
      const mergedDeadline = parsed.deadline ?? existing?.deadline ?? fallback.deadline ?? null;
      const missingReq = computeMissingRequiredFields({
        quantity: mergedQty,
        finish: mergedFinish,
        delivery_location: mergedCity,
        deadline: mergedDeadline,
      });

      return {
        extraction: {
          ...parsed,
          quantity: mergedQty,
          finish: mergedFinish,
          delivery_location: mergedCity,
          deadline: mergedDeadline,
          language: fallback.language,
          missing_required: missingReq,
        },
        providerUsed: `groq:${cfg.llm.model}`,
      };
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
      const missingReq = computeMissingRequiredFields({
        quantity: parsed.quantity ?? existing?.quantity,
        finish: parsed.finish ?? existing?.finish,
        delivery_location: parsed.delivery_location ?? existing?.delivery_location,
        deadline: parsed.deadline ?? existing?.deadline,
      });
      return {
        extraction: { ...parsed, language: fallback.language, missing_required: missingReq },
        providerUsed: `openai:${cfg.llm.model}`,
      };
    }
  } catch (err) {
    console.warn("LLM extraction fallback triggered:", err instanceof Error ? err.message : err);
  }

  return { extraction: fallback, providerUsed: "deterministic-mock" };
}

export const OwnerVoiceIntentSchema = z.object({
  intent: z.enum(["close_sale", "status_check", "unknown"]),
  enquiry_code: z.string().nullable(),
  customer_name: z.string().nullable(),
  reason: z.string(),
});

export interface VoiceCommandTargetEnquiry {
  id: string;
  enquiry_code: string;
  customer_name: string;
  product_name: string;
  quantity: number;
  estimated_quote_inr: number;
  status: string;
}

export interface OwnerVoiceClassification {
  intent: "close_sale" | "status_check" | "unknown";
  target_enquiry: VoiceCommandTargetEnquiry | null;
  reason: string;
  providerUsed: string;
}

export function deterministicClassifyVoiceCommand(
  transcript: string,
  candidates: VoiceCommandTargetEnquiry[]
): OwnerVoiceClassification {
  const lower = transcript.toLowerCase();
  const isCloseSale =
    /\b(close|confirm|lock|approve|proceed|start|book)\b/i.test(lower) ||
    /உறுதி|முடி|சேல்|ஆர்டர்/.test(transcript);
  const isStatus = /\b(status|update|how many|briefing|summary)\b/i.test(lower);

  const codeMatch = transcript.match(/ENQ-\d{4}-\d+/i)?.[0]?.toUpperCase();
  let matched =
    (codeMatch ? candidates.find((c) => c.enquiry_code.toUpperCase() === codeMatch) : undefined) ??
    candidates.find((c) => lower.includes(c.customer_name.toLowerCase())) ??
    candidates.find((c) =>
      c.product_name
        .toLowerCase()
        .split(" ")
        .some((word) => word.length > 3 && lower.includes(word))
    ) ??
    candidates.find((c) => c.status !== "order_confirmed" && c.status !== "cancelled") ??
    candidates[0] ??
    null;

  if (!isCloseSale && !isStatus) {
    return {
      intent: "unknown",
      target_enquiry: null,
      reason: "Could not identify a close_sale or status_check command.",
      providerUsed: "deterministic-mock",
    };
  }

  return {
    intent: isCloseSale ? "close_sale" : "status_check",
    target_enquiry: matched,
    reason: isCloseSale
      ? `Matched close-sale intent for ${matched?.enquiry_code ?? "latest enquiry"}`
      : "Status check requested",
    providerUsed: "deterministic-mock",
  };
}

export async function classifyOwnerVoiceCommand(
  transcript: string,
  candidates: VoiceCommandTargetEnquiry[]
): Promise<OwnerVoiceClassification> {
  const cfg = getConfig();
  const fallback = deterministicClassifyVoiceCommand(transcript, candidates);

  if (cfg.llm.provider === "groq" && cfg.llm.groqApiKey && candidates.length > 0) {
    try {
      const systemPrompt = `You classify an Indian MSME owner's voice command (English, Tamil, or Tanglish).
Active enquiries: ${JSON.stringify(candidates)}
Return ONLY valid JSON:
{
  "intent": "close_sale" | "status_check" | "unknown",
  "enquiry_code": string | null,
  "customer_name": string | null,
  "reason": string
}`;
      const raw = await callOpenAICompatibleJson(
        cfg.llm.groqBaseUrl,
        cfg.llm.groqApiKey,
        cfg.llm.model || "llama-3.3-70b-versatile",
        systemPrompt,
        `Owner transcript: "${transcript}"`
      );
      const parsed = OwnerVoiceIntentSchema.parse(JSON.parse(raw));
      const target =
        (parsed.enquiry_code
          ? candidates.find(
              (c) => c.enquiry_code.toUpperCase() === parsed.enquiry_code!.toUpperCase()
            )
          : undefined) ??
        (parsed.customer_name
          ? candidates.find((c) =>
              c.customer_name.toLowerCase().includes(parsed.customer_name!.toLowerCase())
            )
          : undefined) ??
        fallback.target_enquiry;

      return {
        intent: parsed.intent,
        target_enquiry: parsed.intent === "close_sale" ? target : null,
        reason: parsed.reason,
        providerUsed: `groq:${cfg.llm.model}`,
      };
    } catch (err) {
      console.warn("Voice intent Groq fallback:", err instanceof Error ? err.message : err);
    }
  }

  return fallback;
}
