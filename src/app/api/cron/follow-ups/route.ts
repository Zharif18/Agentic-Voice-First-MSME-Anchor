import { NextRequest, NextResponse } from "next/server";
import { getConfig } from "@/lib/config";
import { getState, updateRow } from "@/lib/db/store";
import { recordAuditEvent } from "@/lib/domain/audit";
import { sendWhatsAppMessage } from "@/lib/whatsapp/client";

export async function POST(req: NextRequest) {
  const cfg = getConfig();
  let forceAll = false;
  try {
    const body = (await req.json()) as { forceAll?: boolean };
    forceAll = Boolean(body.forceAll);
  } catch {
    forceAll = false;
  }

  // Require cron secret if invoked externally without forceAll in demo mode
  const authHeader = req.headers.get("authorization");
  if (!cfg.demoMode && authHeader !== `Bearer ${cfg.cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const state = await getState();
  const nowMs = Date.now();
  const due = state.follow_ups.filter(
    (f) =>
      f.status === "scheduled" &&
      !f.requires_owner_approval &&
      (forceAll || new Date(f.scheduled_for).getTime() <= nowMs)
  );

  let sentCount = 0;
  for (const item of due) {
    const customer = state.customers.find((c) => c.whatsapp_phone === item.recipient_phone);
    const msg = await sendWhatsAppMessage({
      businessId: item.business_id,
      to: item.recipient_phone,
      role: item.entity_type === "rfq" ? "supplier" : "customer",
      body: item.message_text,
      lastInboundAt: customer?.last_inbound_at ?? null,
      templateName: cfg.whatsapp.templates.followup,
      templateParams: [item.recipient_name, item.message_text],
      relatedEntityType: item.entity_type,
      relatedEntityId: item.entity_id,
    });

    await updateRow("follow_ups", item.id, {
      status: msg.status === "failed" ? "failed" : "sent",
      sent_at: new Date().toISOString(),
    });

    await recordAuditEvent({
      businessId: item.business_id,
      actorType: "system",
      actorId: "followup_scheduler",
      action: "followup_sent",
      entityType: "follow_ups",
      entityId: item.id,
      details: { recipient: item.recipient_phone, status: msg.status },
    });

    sentCount += 1;
  }

  return NextResponse.json({ ok: true, processed: sentCount });
}
