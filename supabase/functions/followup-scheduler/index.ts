// Supabase Edge Function: Follow-Up Reminder Scheduler
// Invoke via Supabase Cron (pg_cron / Scheduled Edge Functions) or HTTP POST.
// Calls the Next.js /api/cron/follow-ups endpoint or processes due follow_ups directly.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(async (req: Request) => {
  const cronSecret = Deno.env.get("CRON_SECRET");
  if (cronSecret && req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const waPhoneId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
  const waToken = Deno.env.get("WHATSAPP_ACCESS_TOKEN");
  const templateName = Deno.env.get("WHATSAPP_TEMPLATE_FOLLOWUP") ?? "sme_followup_reminder";

  const supabase = createClient(supabaseUrl, serviceKey);
  const nowIso = new Date().toISOString();

  const { data: dueFollowUps, error } = await supabase
    .from("follow_ups")
    .select("*")
    .eq("status", "scheduled")
    .eq("requires_owner_approval", false)
    .lte("scheduled_for", nowIso)
    .limit(50);

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  }

  let processed = 0;
  for (const item of dueFollowUps ?? []) {
    let status = "simulated";
    if (waPhoneId && waToken) {
      const resp = await fetch(`https://graph.facebook.com/v21.0/${waPhoneId}/messages`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${waToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: item.recipient_phone,
          type: "template",
          template: {
            name: templateName,
            language: { code: "en" },
            components: [
              {
                type: "body",
                parameters: [{ type: "text", text: item.message_text }],
              },
            ],
          },
        }),
      });
      status = resp.ok ? "sent" : "failed";
    }

    await supabase
      .from("follow_ups")
      .update({ status: status === "failed" ? "failed" : "sent", sent_at: new Date().toISOString() })
      .eq("id", item.id);

    await supabase.from("whatsapp_messages").insert({
      business_id: item.business_id,
      direction: "outbound",
      counterparty_phone: item.recipient_phone,
      counterparty_role: item.entity_type === "rfq" ? "supplier" : "customer",
      message_type: "template",
      template_name: templateName,
      body: item.message_text,
      within_24h_window: false,
      status,
      related_entity_type: item.entity_type,
      related_entity_id: item.entity_id,
    });

    processed += 1;
  }

  return new Response(JSON.stringify({ ok: true, processed }), {
    headers: { "Content-Type": "application/json" },
  });
});
