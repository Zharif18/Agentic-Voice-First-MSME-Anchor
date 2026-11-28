import { NextRequest, NextResponse } from "next/server";
import { verifyMetaSignature, verifyWebhookChallenge } from "@/lib/whatsapp/client";
import { MetaWebhookPayload, processMetaWebhookPayload } from "@/lib/whatsapp/webhook-processor";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const result = verifyWebhookChallenge(mode, token, challenge);
  if (!result.valid) {
    return NextResponse.json({ error: "Verification failed" }, { status: 403 });
  }
  return new NextResponse(result.challenge, { status: 200 });
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const signature = req.headers.get("x-hub-signature-256");

  if (!verifyMetaSignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid Meta webhook signature" }, { status: 401 });
  }

  let payload: MetaWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as MetaWebhookPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const summary = await processMetaWebhookPayload(payload);
  return NextResponse.json({ ok: true, ...summary });
}
