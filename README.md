# SME Anchor

> Voice-first, WhatsApp-native operations platform for manufacturing MSMEs.

## 1.How it functions?

SME Anchor is a standalone, voice-first, WhatsApp-native operations system built for Indian manufacturing MSMEs (demonstrated on TeakCraft Modular Furniture Pvt. Ltd., Pune MIDC, backed by 33 Supabase PostgreSQL tables). It converts unstructured buyer WhatsApp messages into 3-item Bills of Materials (BOM), Available-to-Promise (ATP) stock calculations, shortage Purchase Requisitions (PR), multi-supplier RFQs with zero-login mobile quote links (`/quote/[token]`), and ranked landed-cost vendor comparisons—while enforcing idempotent owner approval gates and a 22-state immutable audit trail before any external commitment executes.

## 2. Key features

- **WhatsApp intake with Groq-powered message classification and auto-reply:** Extracts product, quantity, specs, deadline, city, and budget using `llama-3.3-70b-versatile` (with deterministic fallback), sends `/samples` links within the 24-hour window, schedules follow-ups, and alerts the owner across 3 adapters (`simulation`, `meta`, `baileys`).

![Inbox](docs/screenshots/inbox.png)
*Customer inbox (`/inbox`) showing qualified leads (`ENQ-2026-102`, `ENQ-2026-101`), delivery locations, estimated order values, and latest WhatsApp status.*

- **BOM expansion, ATP calculation, and shortage PR generation:** On owner order confirmation, creates a Work Order (`jobs`), expands the 3-material BOM with wastage margins, computes `ATP = max(0, on_hand - reserved) + incoming`, reserves free stock, and raises a shortage PR when net stock is insufficient.

![Job Detail](docs/screenshots/job-detail.png)
*Job detail (`/jobs/[id]`) displaying the 3-material BOM, ATP balance (`-41 sheet` shortage on `18mm BWR Marine Plywood`), PR/RFQ/PO status, and manufacturing timeline.*

- **Multi-supplier RFQ broadcast with zero-login quote links:** Selects up to 3 relevant suppliers by material category and reliability, dispatches cryptographic `/quote/[token]` WhatsApp links after owner approval, and captures structured vendor pricing with attachment uploads.
- **Landed-cost quote normalization:** Normalizes base unit price, freight, 18% GST, MOQ excess overage, lead time, factory distance, and on-time reliability to rank suppliers transparently and draft a Purchase Order plus 3-way PO–GRN–Invoice matching.

![Supplier Quote Form](docs/screenshots/quote-token.png)
*Mobile zero-login supplier quote submission form (`/quote/[token]`) capturing unit price, freight, 18% GST, lead time, MOQ, and payment terms.*

- **Immutable audit trail with idempotent approval gates:** Hard-gates PR approval, RFQ dispatch, supplier selection, PO issuance, and payment release through `approval-agent.ts` using idempotency keys and append-only `audit_events`.

![Audit Log](docs/screenshots/audit.png)
*Immutable compliance ledger and WhatsApp wire log (`/audit`) showing state transitions, actor signatures, and inbound/outbound message records.*

- **Voice-first interface supporting English, Tamil, and Tanglish:** Supports Push-to-Talk (`en-IN` / `ta-IN` / `auto`), typed fallback commands, and bidirectional live voice across 14 Zod-validated intents and 16 page UI actions (such as supplier chat filtering).

## 3. Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js 15 (`15.5.29`), React 19, TypeScript (`5.8.2`), Tailwind CSS |
| Backend | Next.js API routes, Node.js |
| Database | Supabase (PostgreSQL 33 tables + RLS, Auth, Storage) |
| LLM | Groq (`llama-3.3-70b-versatile`) with deterministic fallback |
| STT | Sarvam Saaras v4 (`saaras:v4`, primary), Groq Whisper (`whisper-large-v3`, fallback) |
| Conversational voice | Gemini Live API (WebSocket, bidirectional) with `groq-loop` fallback |
| WhatsApp | Simulation / Meta Cloud API / Baileys (3-adapter `WhatsAppChannelAdapter`) |
| Testing | Vitest (`3.0.9`), Zod (`3.24.2`) |

## 4. Voice architecture

```text
Mic -> VAD -> Sarvam STT -> Gemini Live (tools) -> Approval gate -> Action -> Audit log
```

1. **Mic & VAD:** Browser captures push-to-talk WAV (capped at 30s / 25 MB) or 16 kHz PCM stream with voice activity detection (`GlobalVoiceController`).
2. **Sarvam STT:** `/api/voice/transcribe` routes audio to Sarvam `saaras:v4` (`auto` / `en-IN` / `ta-IN`) over `node:https`, failing over automatically to Groq `whisper-large-v3` on error.
3. **Gemini Live / Intent Tools:** Bidirectional Gemini Live WebSocket (`/api/voice/live-token` + `/api/voice/tool`) or `/api/voice/intent` resolves read queries immediately and maps write requests to `propose_*` tools.
4. **Approval Gate:** Write actions (`confirm_order`, `send_rfq`, `approve_supplier`, `issue_po`) create a single pending confirmation card with an idempotency key and **never** execute until explicit owner confirmation (`"yes"` / `"confirm"` / `"ஆமா"` / `"சரி"` or tap).
5. **Action & Audit Log:** Confirmed writes trigger the backend domain agent (`close-sale`, `procurement-agent`, `approval-agent`), emit UI navigation/refresh events, and append an immutable `audit_events` row.

![Voice Test Lab](docs/screenshots/voice-test.png)
*Multilingual Voice Benchmark & STT Lab (`/voice-test`) with `Auto`, `en`, and `ta` decoding comparison and Tanglish/Tamil intent test phrases.*

![Floating Voice and Live Captions](docs/screenshots/voice-floating-captions.png)
*Start Here hub (`/`) with the Voice Cheat Card, 3 context-aware phrase chips, and the single confirmation gate triggered by `"Confirm order for Shyamalan"`.*

## 5. Additional Operations & Governance Screens

![Start Here Judge Hub](docs/screenshots/start-here-hub.png)
*Default `"Start here"` judge landing page (`/`) featuring hero stats, guided tour checklist, safety notice, and persistent `Guide` chip.*

![Login](docs/screenshots/login.png)
*Supabase Auth owner login (`/login`) with one-click Demo Mode entry.*

![Jobs Lifecycle](docs/screenshots/jobs.png)
*Production Jobs board (`/jobs`) tracking active work orders across the 22-state manufacturing lifecycle and material shortage alerts.*

![Procurement](docs/screenshots/procurement.png)
*Procurement & Supplier Management (`/procurement`) displaying the supplier directory, voice-filterable WhatsApp chat (`Filter Chat`), and RFQ quote rankings.*

![Inventory](docs/screenshots/inventory.png)
*Inventory & ATP ledger (`/inventory`) showing on-hand stock, job reservations, incoming POs, and net shortages (`Fill 18 sheet!`).*

![Suppliers](docs/screenshots/suppliers.png)
*Verified Supplier CRM (`/suppliers`) tracking GSTINs, factory distance, average lead days, and on-time reliability scores.*

![Approvals](docs/screenshots/approvals.png)
*Governance & Owner Approval Inbox (`/approvals`) with idempotency keys and one-tap `Approve & Dispatch`, `Request Revision`, and `Reject` controls.*

## 6. Setup

```bash
git clone <repo-url>
cd Agentic-Voice-First-SME-Anchor
npm install
cp .env.example .env.local
```

1. Fill your API keys (`GROQ_API_KEY`, `SARVAM_API_KEY`, and optionally `GEMINI_API_KEY`) in `.env.local`.
2. For zero-config local seeding, keep `DEMO_MODE=true` (uses `.demo-store.json`).
3. For PostgreSQL persistence, set `DEMO_MODE=false`, configure Supabase keys below, and run `supabase/migrations/0001_initial_schema.sql` through `0004_storefront_tamil_voice.sql` (plus optional `supabase/seed.sql`).
4. Start the local dev server:

```bash
npm run dev
```

Or run everything with Docker (no `.env` or API keys required). From the project
folder, use this single command:

```powershell
docker compose up --build
```

Compose builds the app and automatically pulls the `node:22-slim` base image if
needed; you do not need to run `docker pull` separately. Open
`http://localhost:3000` and leave the terminal running while you use the app.

Press **Ctrl+C** in that terminal to stop the app. Alternatively, run
`docker compose down` from the project folder. To start it again, use
`docker compose up`; add `--build` when you want to rebuild the image.

## Screenshot Index (Pages 1–12)

| # | Route | View Captured | File |
| --- | --- | --- | --- |
| 1 | `/login` | Supabase Auth owner login + Demo Mode link | [`docs/screenshots/login.png`](docs/screenshots/login.png) |
| 2 | `/inbox` | Customer leads & WhatsApp intake list | [`docs/screenshots/inbox.png`](docs/screenshots/inbox.png) |
| 3 | `/jobs` | 22-state manufacturing lifecycle board | [`docs/screenshots/jobs.png`](docs/screenshots/jobs.png) |
| 4 | `/jobs/[id]` | 3-material BOM, ATP & shortage PR view | [`docs/screenshots/job-detail.png`](docs/screenshots/job-detail.png) |
| 5 | `/procurement` | Supplier directory, RFQ list & quote comparison | [`docs/screenshots/procurement.png`](docs/screenshots/procurement.png) |
| 6 | `/quote/[token]` | Mobile zero-login supplier quote submission | [`docs/screenshots/quote-token.png`](docs/screenshots/quote-token.png) |
| 7 | `/inventory` | Inventory on-hand, reserved & ATP shortages | [`docs/screenshots/inventory.png`](docs/screenshots/inventory.png) |
| 8 | `/suppliers` | Verified vendor CRM & reliability ledger | [`docs/screenshots/suppliers.png`](docs/screenshots/suppliers.png) |
| 9 | `/approvals` | Pending approvals with Approve/Revise/Reject | [`docs/screenshots/approvals.png`](docs/screenshots/approvals.png) |
| 10 | `/audit` | Immutable audit events & WhatsApp wire log | [`docs/screenshots/audit.png`](docs/screenshots/audit.png) |
| 11 | `/voice-test` | Auto / EN / தமிழ் STT benchmark & intent lab | [`docs/screenshots/voice-test.png`](docs/screenshots/voice-test.png) |
| 12 | `/` | Start Here judge hub, tour & capabilities | [`docs/screenshots/start-here-hub.png`](docs/screenshots/start-here-hub.png) |
| 13 | `/` | Floating voice bar, chips & confirm gate | [`docs/screenshots/voice-floating-captions.png`](docs/screenshots/voice-floating-captions.png) |

## 7. Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | When `DEMO_MODE=false` | Supabase project URL (`SUPABASE_URL`) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | When `DEMO_MODE=false` | Supabase public anon key (`SUPABASE_ANON_KEY`) |
| `SUPABASE_SERVICE_ROLE_KEY` | When `DEMO_MODE=false` | Server-side Supabase service role key |
| `GROQ_API_KEY` | Yes (fallback exists) | Groq LLM (`llama-3.3-70b-versatile`) & Whisper STT fallback |
| `SARVAM_API_KEY` | Yes (for primary STT) | Sarvam AI `saaras:v4` speech-to-text |
| `GEMINI_API_KEY` | Optional | Server-side Gemini Live ephemeral token minting |
| `GEMINI_LIVE_MODEL` | Optional | Gemini Live model ID (default `gemini-3.8-live`) |
| `VOICE_ENGINE` | Optional | `gemini-live` (default) or `groq-loop` |
| `WHATSAPP_PROVIDER` | Optional | `simulation` (default), `meta`, or `baileys` |

## 8. Demo walkthrough

Follow the [3-minute demo flow](docs/DEMO_SCRIPT.md): **WhatsApp intake (`/inbox`) -> order confirmation -> BOM/ATP shortage (`/jobs/[id]`) -> multi-supplier RFQ (`/procurement`) -> mobile quote comparison (`/quote/[token]`) -> PO approval (`/approvals`) -> audit log (`/audit`)**. Visit `/demo` at any time to execute all **17 end-to-end steps** automatically as a one-click backup.

## 9. Testing

Verified on current codebase (`tests/*.test.ts`, `tsc`, `next build`):

- `npm test` — **70/70 tests passed** across **6 test files** (`tests/start-here-hub.test.ts` 4, `tests/baileys.test.ts` 10, `tests/storefront-voice.test.ts` 8, `tests/core.test.ts` 11, `tests/gemini-live-voice.test.ts` 12, `tests/voice-interface.test.ts` 25)
- `npm run typecheck` — **0 TypeScript errors** (`tsc --noEmit`)
- `npm run build` — **Passed** (`next build` Next.js 15.5.29, `27/27` static pages generated, 41 app/API routes)

## 10. Known limitations

- **Baileys is local-testing only:** Unofficial WhatsApp Web bridge requires a persistent Node.js process; production deployments must use `WHATSAPP_PROVIDER=meta` (Meta Cloud API) or `simulation`.
- **Owner alert rate-limit exception in dev logs:** High-volume customer simulation can trigger the 3/day per-recipient rate limit on `OWNER_WHATSAPP_PHONE` under `BaileysAdapter` if alerts are not exempted.
- **Auth middleware not enforced:** `/login` integrates Supabase Auth, but dashboard routes currently read via server-side service role without redirect middleware for demo speed; enable role-based middleware before multi-tenant production.
- **Tamil/Tanglish voice STT tuning:** Code-switched Tamil/English domain vocabulary and Gemini Live audio stability depend on network conditions and external model keys (`groq-loop` + Sarvam fallback handles outages gracefully).

## 11. Roadmap

- **Phase 2 (Production Hardening):** Switch default live WhatsApp adapter to Meta Cloud API (`WHATSAPP_PROVIDER=meta`), enforce Next.js Supabase Auth + RBAC middleware (`owner`, `sales`, `procurement`, `store`), schedule `followup-scheduler` Edge Function via `pg_cron`, and deploy on Vercel (with Meta adapter) or persistent Node container.
- **Phase 3 (Multi-Factory MSME Scale):** Split-award RFQs across multiple suppliers, one-click GST Purchase Order PDF export + Tally/Zoho Books sync, shopfloor operator WhatsApp check-ins (`cutting done`, `QC passed`) updating the 22-state lifecycle, and 5-minute self-serve catalog + BOM onboarding.
