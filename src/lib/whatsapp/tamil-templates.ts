export type CustomerLanguage = "ta" | "tanglish" | "en";

export const TAMIL_STRINGS = {
  greeting: "வணக்கம்! TeakCraft Modular Furniture-க்கு நல்வரவு.",
  productIntro: (productName: string, tamilCaption?: string | null) =>
    tamilCaption
      ? `நீங்கள் தேர்வு செய்த பொருள்: ${productName} (${tamilCaption}).`
      : `நீங்கள் கேட்ட பொருள்: ${productName}.`,
  askMissingHeader: "துல்லியமான விலைப்பட்டியல் தயாரிக்க கீழ்க்கண்ட விவரங்களைப் பகிரவும்:",
  missingFieldQuestions: {
    quantity: "• எத்தனை எண்ணிக்கை (Quantity) தேவை?",
    finish: "• எந்த பினிஷ் (Finish) வேண்டும்? (எ.கா. Burma Teak Matte / Walnut)",
    city: "• டெலிவரி செய்ய வேண்டிய நகரம் (City) எது?",
    deadline: "• எப்போதுக்குள் டெலிவரி (Deadline) தேவை?",
  },
  completeReady:
    "நன்றி! உங்கள் தேவைக்கான அனைத்து விவரங்களும் பெறப்பட்டன. எங்கள் உரிமையாளர் விரைவில் உங்களைத் தொடர்பு கொண்டு உறுதி செய்வார்.",
  sampleMessage: (productName: string, appUrl: string) =>
    `இதோ ${productName} மாதிரி புகைப்படம் மற்றும் விவரங்கள். மேலும் மாதிரிகளுக்கு: ${appUrl}/samples`,
} as const;

const TANGLISH_KEYWORDS = [
  "venum",
  "evlo",
  "irukka",
  "sollunga",
  "annupunga",
  "anupunga",
  "kedaikuma",
  "panni",
  "eppo",
  "enga",
  "vanakkam",
  "nandri",
  "enna",
  "rate",
  "photo annupu",
  "teak wood venum",
];

export function detectCustomerLanguage(text: string): CustomerLanguage {
  if (/[\u0B80-\u0BFF]/.test(text)) {
    return "ta";
  }
  const lower = text.toLowerCase();
  const hits = TANGLISH_KEYWORDS.filter((kw) => new RegExp(`\\b${kw}\\b`, "i").test(lower));
  if (hits.length >= 1) {
    return "tanglish";
  }
  return "en";
}

export type RequiredSalesField = "quantity" | "finish" | "city" | "deadline";

export function buildMultilingualSalesReply(params: {
  language: CustomerLanguage;
  customerName?: string | null;
  productName: string;
  tamilCaption?: string | null;
  missingFields: RequiredSalesField[];
  sampleRequested?: boolean;
  appUrl: string;
}): string {
  const { language, customerName, productName, tamilCaption, missingFields, sampleRequested, appUrl } =
    params;

  if (language === "ta") {
    const lines: string[] = [
      TAMIL_STRINGS.greeting,
      TAMIL_STRINGS.productIntro(productName, tamilCaption),
    ];
    if (sampleRequested) {
      lines.push(TAMIL_STRINGS.sampleMessage(productName, appUrl));
    }
    if (missingFields.length > 0) {
      lines.push(TAMIL_STRINGS.askMissingHeader);
      for (const f of missingFields) {
        lines.push(TAMIL_STRINGS.missingFieldQuestions[f]);
      }
    } else {
      lines.push(TAMIL_STRINGS.completeReady);
    }
    return lines.join("\n");
  }

  if (language === "tanglish") {
    const missingLabelMap: Record<RequiredSalesField, string> = {
      quantity: "quantity (etthanai units)",
      finish: "finish (Teak Matte / Walnut)",
      city: "delivery city",
      deadline: "delivery date / deadline",
    };
    const askList = missingFields.map((f) => missingLabelMap[f]).join(", ");
    const base = `Vanakkam ${customerName ?? ""} ji! Thanks for choosing ${productName}${
      tamilCaption ? ` (${tamilCaption})` : ""
    }.`;
    if (sampleRequested && missingFields.length === 0) {
      return `${base} Sample photos sent above (${appUrl}/samples). ${TAMIL_STRINGS.completeReady}`;
    }
    if (missingFields.length > 0) {
      return `${base} Exact quote ready panna, please share: ${askList}.`;
    }
    return `${base} Ellaa details-um received! Enga owner Rajesh ji ungalai seekiram follow-up pannuvaar.`;
  }

  // English
  const missingEnMap: Record<RequiredSalesField, string> = {
    quantity: "quantity",
    finish: "preferred finish (e.g. Burma Teak Matte / Walnut)",
    city: "delivery city",
    deadline: "target delivery deadline",
  };
  const greeting = `Namaste${customerName ? ` ${customerName}` : ""}! Thank you for your interest in ${productName} from TeakCraft Modular Furniture.`;
  if (sampleRequested && missingFields.length === 0) {
    return `${greeting} Here are the product sample photos & specs (${appUrl}/samples). All required details are complete — our owner will follow up shortly.`;
  }
  if (missingFields.length > 0) {
    const list = missingFields.map((f) => missingEnMap[f]).join(", ");
    return `${greeting} To prepare your exact quotation, could you please share: ${list}?`;
  }
  return `${greeting} All required details are captured — our owner will follow up with your formal quote shortly.`;
}
