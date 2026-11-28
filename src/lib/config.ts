export function getConfig() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

  const hasValidSupabase =
    Boolean(supabaseUrl) &&
    !supabaseUrl.includes("your-project-ref") &&
    Boolean(supabaseServiceRoleKey) &&
    !supabaseServiceRoleKey.includes("your-supabase");

  const demoModeEnv = process.env.DEMO_MODE;
  const demoMode = demoModeEnv === "true" || !hasValidSupabase;

  const waPhoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID ?? "";
  const waAccessToken = process.env.WHATSAPP_ACCESS_TOKEN ?? "";
  const hasLiveWhatsApp =
    Boolean(waPhoneNumberId) &&
    !waPhoneNumberId.includes("your-phone") &&
    Boolean(waAccessToken) &&
    !waAccessToken.includes("your-meta");

  const waSimulationMode =
    process.env.WHATSAPP_SIMULATION_MODE === "true" || !hasLiveWhatsApp;

  return {
    appUrl: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
    demoMode,
    hasValidSupabase,
    supabaseUrl,
    supabaseAnonKey,
    supabaseServiceRoleKey,
    supabaseStorageBucket: process.env.SUPABASE_STORAGE_BUCKET ?? "sme-anchor-files",
    whatsapp: {
      apiVersion: process.env.WHATSAPP_API_VERSION ?? "v21.0",
      phoneNumberId: waPhoneNumberId || "100000000000001",
      wabaId: process.env.WHATSAPP_BUSINESS_ACCOUNT_ID ?? "200000000000001",
      accessToken: waAccessToken,
      verifyToken: process.env.WHATSAPP_VERIFY_TOKEN ?? "sme-anchor-verify-token-change-me",
      appSecret: process.env.WHATSAPP_APP_SECRET ?? "",
      simulationMode: waSimulationMode,
      ownerPhone: process.env.OWNER_WHATSAPP_PHONE ?? "919876543210",
      templates: {
        followup: process.env.WHATSAPP_TEMPLATE_FOLLOWUP ?? "sme_followup_reminder",
        rfq: process.env.WHATSAPP_TEMPLATE_RFQ ?? "sme_supplier_rfq",
        ownerAlert: process.env.WHATSAPP_TEMPLATE_OWNER_ALERT ?? "sme_owner_approval_alert",
      },
    },
    llm: {
      provider: (process.env.LLM_PROVIDER ?? "groq") as "groq" | "openai" | "gemini" | "mock",
      model: process.env.LLM_MODEL ?? "llama-3.3-70b-versatile",
      groqApiKey: process.env.GROQ_API_KEY ?? "",
      groqBaseUrl: process.env.GROQ_BASE_URL ?? "https://api.groq.com/openai/v1",
      openaiApiKey: process.env.OPENAI_API_KEY ?? "",
      openaiBaseUrl: process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1",
      geminiApiKey: process.env.GEMINI_API_KEY ?? "",
    },
    cronSecret: process.env.CRON_SECRET ?? "dev-cron-secret-change-me",
  };
}
