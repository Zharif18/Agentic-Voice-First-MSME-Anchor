# SME Anchor — 90-Second Demo Script

Use this script for a live walkthrough at `http://localhost:3000`.

### 0:00 – 0:15 | Command Center & WhatsApp Status (`/`)
- Point out **TeakCraft Modular Furniture Pvt. Ltd. (Pune)**, the live **WhatsApp Business Cloud API** status card, active enquiry, confirmed job shortage, and 4 pending owner approvals.
- Emphasize the core rule: **Agents draft and recommend; the owner approves every consequential action.**

### 0:15 – 0:35 | Customer WhatsApp Enquiry & Sample Request (`/inbox`)
- Open **Inbox** and click **Prompt #1** (`30 Modular Teak Executive Workstations in Pune, 18 days`).
- Send as customer WhatsApp → Sales Agent (Groq / fallback) extracts product, qty, location, deadline, and asks clarifying details within the 24-hour customer-service window.
- Send **Prompt #2** (`sample photos`) → Sales Agent replies with the `/samples` link and creates a scheduled follow-up in `/calendar`.

### 0:35 – 0:55 | Order Confirmation, BOM & Shortage Detection (`/inbox` → `/jobs/[id]`)
- Click **Owner Confirm Order → Create Job & BOM**.
- Planning Agent creates the `Job` + 3-item BOM; Inventory Agent detects the **18mm BWR Marine Plywood** shortage and drafts a **Purchase Requisition (PR)** awaiting owner approval.

### 0:55 – 1:15 | Owner Approvals, Supplier Links & Normalized Ranking (`/approvals` → `/procurement`)
- In `/approvals`, approve the **PR** → Procurement Agent drafts the **RFQ** for 3 suppliers.
- Approve **RFQ Send** → WhatsApp RFQ messages with unique no-login `/quote/[token]` links are dispatched.
- Open one `/quote/[token]` link (or click **Simulate Supplier Quotes** in `/procurement`) to collect 3 structured quotes (price, freight, 18% GST, MOQ, lead time).
- Show the **Normalized Quotation Comparison** table ranking **Precision Wood & Hardware Co. (Supplier C)** #1.

### 1:15 – 1:30 | Draft PO, Final Approval & Job Timeline (`/approvals` → `/jobs/[id]` → `/audit`)
- Approve **Supplier C** → System creates a **Draft PO**.
- Approve the **PO** → Sent via WhatsApp, incoming inventory updates, and the **22-state Job Timeline** + **Audit Log** reflect every actor and state transition.
- *(Shortcut)*: Visit `/demo` and click **Run Full 17-Step Demo** to run the entire sequence automatically in seconds.
