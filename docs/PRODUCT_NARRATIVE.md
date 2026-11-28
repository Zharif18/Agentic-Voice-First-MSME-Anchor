# SME Anchor — One-Page Product Narrative

## The Problem
Over 63 million Indian MSMEs run their factory floor, customer negotiations, and raw-material purchasing almost entirely on WhatsApp voice notes, scattered chats, and Excel sheets. Traditional ERPs fail on the shopfloor because they demand desktop data entry from owners who make decisions while walking between machines—and autonomous AI bots are unsafe because a single unapproved discount, wrong PO quantity, or unverified supplier commitment destroys cash flow.

## The Solution: SME Anchor
**SME Anchor** is a standalone, WhatsApp-first operations platform built specifically for Indian manufacturing MSMEs. Customers enquire on the owner's existing WhatsApp Business number, suppliers submit structured quotations on zero-login mobile web links, and the owner retains absolute decision authority through one-tap **Approve / Revise / Reject** controls on both WhatsApp interactive buttons and a mobile-first dashboard.

## How the 5 Modular Agents Work Together
1. **Sales Agent**: Qualifies inbound WhatsApp enquiries using Groq LLM, extracts product, quantity, specifications, deadline, delivery location, and budget, answers with clarifying questions or sample gallery links (`/samples`), creates follow-up reminders, and alerts the owner.
2. **Planning Agent**: Once the owner confirms an order, converts the enquiry into a tracked Work Order (`Job`) with a Bill of Materials (BOM) and production schedule.
3. **Inventory Agent**: Checks on-hand stock, existing reservations, and incoming Purchase Orders to compute Available-to-Promise (ATP) and exact material shortages, drafting a Purchase Requisition (PR) when stock is short.
4. **Procurement Agent**: Selects qualified local suppliers, drafts RFQs with unique cryptographic mobile links (`/quote/[token]`), normalizes submitted quotations across unit cost, freight, GST, MOQ excess, delivery lead time, distance, and supplier reliability, ranks vendors transparently, and drafts Purchase Orders plus 3-way PO–GRN–Invoice matching.
5. **Approval Agent**: Enforces strict human-in-the-loop gates with idempotency keys and a complete 22-state lifecycle audit log. Agents draft and recommend—never autonomously dispatching RFQs, selecting suppliers, issuing POs, or releasing payments.

## Zero-Cost Deployment Architecture
Built entirely on free-tier infrastructure—**Supabase** (PostgreSQL + RLS + Auth + Storage + Edge Functions), **Next.js + TypeScript + Tailwind**, **Meta WhatsApp Business Cloud API**, and **Groq**—SME Anchor lets a manufacturer go from zero to production-testable WhatsApp operations in minutes.
