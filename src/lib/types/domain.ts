export const JOB_LIFECYCLE_STATES = [
  "enquiry_received",
  "qualifying",
  "awaiting_owner_review",
  "quotation_sent",
  "negotiation",
  "order_confirmed",
  "planning",
  "material_shortage_detected",
  "purchase_requisition_pending",
  "procurement_pending",
  "rfq_pending_approval",
  "rfq_sent",
  "quotations_received",
  "supplier_selection_pending",
  "po_pending_approval",
  "po_created",
  "material_in_transit",
  "material_received",
  "production_in_progress",
  "ready_for_dispatch",
  "completed",
  "cancelled",
] as const;

export type JobLifecycleState = (typeof JOB_LIFECYCLE_STATES)[number];

export type UserRole = "owner" | "sales" | "procurement" | "store";

export type ApprovalType =
  | "order_confirmation"
  | "purchase_requisition"
  | "rfq_send"
  | "supplier_reminder"
  | "supplier_negotiation"
  | "supplier_selection"
  | "purchase_order"
  | "goods_acceptance"
  | "payment_release"
  | "customer_commitment";

export type ApprovalStatus = "pending" | "approved" | "revise_requested" | "rejected";
export type ApprovalChannel = "dashboard" | "whatsapp";

export interface Business {
  id: string;
  name: string;
  industry: string;
  gstin?: string | null;
  city: string;
  state: string;
  address?: string | null;
  owner_phone: string;
  currency: string;
  created_at: string;
  updated_at: string;
}

export interface AppUser {
  id: string;
  auth_user_id?: string | null;
  business_id: string;
  full_name: string;
  email: string;
  phone?: string | null;
  role: UserRole;
  is_active: boolean;
  created_at: string;
}

export interface WhatsAppConnection {
  id: string;
  business_id: string;
  phone_number_id: string;
  waba_id?: string | null;
  display_phone_number: string;
  status: "connected" | "simulation" | "disconnected" | "error";
  webhook_verified: boolean;
  last_webhook_at?: string | null;
  last_health_check_at?: string | null;
}

export interface Customer {
  id: string;
  business_id: string;
  name: string;
  company_name?: string | null;
  whatsapp_phone: string;
  email?: string | null;
  city?: string | null;
  gstin?: string | null;
  last_inbound_at?: string | null;
  notes?: string | null;
  created_at: string;
}

export interface Supplier {
  id: string;
  business_id: string;
  name: string;
  contact_person: string;
  whatsapp_phone: string;
  email?: string | null;
  city: string;
  distance_km: number;
  gstin?: string | null;
  categories: string[];
  reliability_score: number;
  past_experience_score: number;
  avg_lead_time_days: number;
  on_time_rate: number;
  is_active: boolean;
}

export interface Product {
  id: string;
  business_id: string;
  sku: string;
  name: string;
  category: string;
  description?: string | null;
  tamil_caption?: string | null;
  photo_url?: string | null;
  unit_price: number;
  standard_lead_days: number;
  sample_available: boolean;
  sample_image_url?: string | null;
  specs: Record<string, string>;
}

export interface Material {
  id: string;
  business_id: string;
  code: string;
  name: string;
  category: string;
  unit: string;
  standard_unit_cost: number;
  reorder_level: number;
  hsn_code?: string | null;
  gst_rate: number;
}

export interface InventoryItem {
  id: string;
  business_id: string;
  material_id: string;
  on_hand_qty: number;
  reserved_qty: number;
  incoming_qty: number;
  warehouse_location: string;
}

export interface InventoryTransaction {
  id: string;
  business_id: string;
  material_id: string;
  job_id?: string | null;
  tx_type: "receipt" | "issue" | "reserve" | "release" | "adjustment";
  quantity: number;
  reference_type?: string | null;
  reference_id?: string | null;
  notes?: string | null;
  created_at: string;
}

export interface Enquiry {
  id: string;
  business_id: string;
  customer_id: string;
  product_id?: string | null;
  enquiry_code: string;
  source?: "whatsapp" | "storefront";
  consent_given?: boolean;
  consent_timestamp?: string | null;
  language?: "en" | "ta" | "tanglish";
  finish?: string | null;
  status:
    | "enquiry_received"
    | "qualifying"
    | "awaiting_owner_followup"
    | "awaiting_owner_review"
    | "quotation_sent"
    | "negotiation"
    | "order_confirmed"
    | "cancelled";
  raw_message: string;
  product_name?: string | null;
  quantity?: number | null;
  specifications?: string | null;
  deadline?: string | null;
  delivery_location?: string | null;
  budget_inr?: number | null;
  sample_requested: boolean;
  sample_sent: boolean;
  missing_fields: string[];
  estimated_quote_inr?: number | null;
  created_at: string;
  updated_at: string;
}

export interface JobTimelineEntry {
  state: JobLifecycleState;
  timestamp: string;
  actor: string;
  note: string;
}

export interface Job {
  id: string;
  business_id: string;
  enquiry_id?: string | null;
  customer_id: string;
  product_id?: string | null;
  job_code: string;
  title: string;
  quantity: number;
  specifications?: string | null;
  delivery_location?: string | null;
  target_delivery_date?: string | null;
  agreed_price_inr?: number | null;
  status: JobLifecycleState;
  production_start_date?: string | null;
  production_end_date?: string | null;
  timeline: JobTimelineEntry[];
  created_at: string;
  updated_at: string;
}

export interface BomItem {
  id: string;
  business_id: string;
  product_id?: string | null;
  job_id?: string | null;
  material_id: string;
  qty_per_unit: number;
  wastage_pct: number;
  notes?: string | null;
}

export interface JobMaterial {
  id: string;
  business_id: string;
  job_id: string;
  material_id: string;
  required_qty: number;
  available_atp_qty: number;
  reserved_qty: number;
  shortage_qty: number;
  status: "sufficient" | "shortage" | "pr_raised" | "ordered" | "received";
}

export interface PurchaseRequisition {
  id: string;
  business_id: string;
  job_id: string;
  pr_number: string;
  status: "draft" | "pending_approval" | "approved" | "rejected" | "converted_to_rfq";
  estimated_total_inr: number;
  required_by_date?: string | null;
  justification?: string | null;
  created_at: string;
}

export interface PurchaseRequisitionItem {
  id: string;
  business_id: string;
  pr_id: string;
  material_id: string;
  shortage_qty: number;
  unit: string;
  estimated_unit_cost: number;
}

export interface Rfq {
  id: string;
  business_id: string;
  job_id: string;
  pr_id: string;
  rfq_number: string;
  title: string;
  status: "draft" | "pending_approval" | "approved" | "sent" | "responses_received" | "closed" | "cancelled";
  quote_deadline?: string | null;
  delivery_city: string;
  notes?: string | null;
  created_at: string;
}

export interface RfqRecipient {
  id: string;
  business_id: string;
  rfq_id: string;
  supplier_id: string;
  secure_token: string;
  token_expires_at: string;
  dispatch_status: "pending" | "sent" | "delivered" | "opened" | "quoted" | "declined";
  sent_at?: string | null;
  whatsapp_message_id?: string | null;
}

export interface SupplierQuotationItem {
  material_id: string;
  material_name?: string;
  qty: number;
  unit_price: number;
}

export interface SupplierQuotation {
  id: string;
  business_id: string;
  rfq_id: string;
  rfq_recipient_id: string;
  supplier_id: string;
  status: "submitted" | "revised" | "shortlisted" | "selected" | "rejected";
  items: SupplierQuotationItem[];
  subtotal_inr: number;
  freight_inr: number;
  tax_pct: number;
  tax_inr: number;
  total_landed_inr: number;
  moq_units: number;
  delivery_date: string;
  lead_time_days: number;
  payment_terms?: string | null;
  validity_days: number;
  attachment_url?: string | null;
  notes?: string | null;
  submitted_via: "web_link" | "simulation" | "whatsapp_media";
  created_at: string;
}

export interface QuotationRevision {
  id: string;
  business_id: string;
  quotation_id: string;
  revision_number: number;
  previous_total_inr: number;
  revised_total_inr: number;
  reason?: string | null;
  snapshot: Record<string, unknown>;
  created_at: string;
}

export interface NormalizedQuotationRow {
  quotation_id: string;
  supplier_id: string;
  supplier_name: string;
  city: string;
  distance_km: number;
  subtotal_inr: number;
  freight_inr: number;
  tax_inr: number;
  total_landed_inr: number;
  effective_unit_cost_inr: number;
  moq_units: number;
  moq_excess_units: number;
  delivery_date: string;
  lead_time_days: number;
  reliability_score: number;
  past_experience_score: number;
  payment_terms: string;
}

export interface QuotationComparison {
  id: string;
  business_id: string;
  rfq_id: string;
  job_id: string;
  recommended_supplier_id?: string | null;
  recommended_quotation_id?: string | null;
  weights: Record<string, number>;
  normalized_rows: NormalizedQuotationRow[];
  summary?: string | null;
  created_at: string;
}

export interface SupplierScore {
  id: string;
  business_id: string;
  comparison_id: string;
  supplier_id: string;
  quotation_id: string;
  price_score: number;
  delivery_score: number;
  moq_score: number;
  reliability_score: number;
  distance_score: number;
  experience_score: number;
  total_weighted_score: number;
  rank: number;
  rationale?: string | null;
}

export interface Approval {
  id: string;
  business_id: string;
  job_id?: string | null;
  approval_type: ApprovalType;
  entity_type: string;
  entity_id: string;
  title: string;
  summary: string;
  recommended_action?: string | null;
  payload: Record<string, unknown>;
  status: ApprovalStatus;
  idempotency_key: string;
  decided_by?: string | null;
  decision_channel?: ApprovalChannel | null;
  decision_notes?: string | null;
  decided_at?: string | null;
  whatsapp_message_id?: string | null;
  created_at: string;
}

export interface PurchaseOrder {
  id: string;
  business_id: string;
  job_id: string;
  rfq_id?: string | null;
  quotation_id?: string | null;
  supplier_id: string;
  po_number: string;
  status: "draft" | "pending_approval" | "approved" | "sent" | "partially_received" | "received" | "cancelled";
  subtotal_inr: number;
  freight_inr: number;
  tax_inr: number;
  total_inr: number;
  expected_delivery_date: string;
  payment_terms?: string | null;
  sent_at?: string | null;
  created_at: string;
}

export interface PurchaseOrderItem {
  id: string;
  business_id: string;
  po_id: string;
  material_id: string;
  quantity: number;
  unit: string;
  unit_price_inr: number;
  line_total_inr: number;
}

export interface GoodsReceipt {
  id: string;
  business_id: string;
  po_id: string;
  job_id: string;
  grn_number: string;
  received_date: string;
  inspection_status: "pending" | "passed" | "partial" | "rejected";
  inspector_notes?: string | null;
  accepted_by_owner: boolean;
  created_at: string;
}

export interface GoodsReceiptItem {
  id: string;
  business_id: string;
  grn_id: string;
  material_id: string;
  ordered_qty: number;
  received_qty: number;
  accepted_qty: number;
  rejected_qty: number;
  defect_notes?: string | null;
}

export interface Invoice {
  id: string;
  business_id: string;
  po_id: string;
  supplier_id: string;
  invoice_number: string;
  invoice_date: string;
  subtotal_inr: number;
  tax_inr: number;
  total_inr: number;
  status: "received" | "matched" | "discrepancy" | "approved_for_payment" | "paid";
  attachment_url?: string | null;
  created_at: string;
}

export interface InvoiceMatch {
  id: string;
  business_id: string;
  invoice_id: string;
  po_id: string;
  grn_id: string;
  match_status: "full_match" | "tolerance_match" | "mismatch";
  po_amount_inr: number;
  grn_accepted_value_inr: number;
  invoice_amount_inr: number;
  variance_inr: number;
  discrepancies: string[];
  created_at: string;
}

export interface Payment {
  id: string;
  business_id: string;
  invoice_id: string;
  po_id: string;
  supplier_id: string;
  amount_inr: number;
  status: "pending_approval" | "approved" | "paid" | "rejected";
  payment_mode?: string | null;
  reference_utr?: string | null;
  paid_at?: string | null;
  created_at: string;
}

export interface SupplierPerformanceEvent {
  id: string;
  business_id: string;
  supplier_id: string;
  po_id?: string | null;
  event_type: "on_time_delivery" | "late_delivery" | "quality_pass" | "quality_defect" | "quote_responsive";
  score_delta: number;
  notes?: string | null;
  created_at: string;
}

export interface FollowUp {
  id: string;
  business_id: string;
  entity_type: "enquiry" | "job" | "rfq" | "po";
  entity_id: string;
  recipient_phone: string;
  recipient_name: string;
  channel: "whatsapp" | "dashboard";
  scheduled_for: string;
  message_text: string;
  status: "scheduled" | "sent" | "cancelled" | "failed";
  requires_owner_approval: boolean;
  sent_at?: string | null;
  created_at: string;
}

export type WhatsAppProvider = "simulation" | "meta" | "baileys";

export interface WhatsAppMessage {
  id: string;
  business_id: string;
  provider?: WhatsAppProvider;
  direction: "inbound" | "outbound";
  counterparty_phone: string;
  counterparty_role: "customer" | "owner" | "supplier";
  wa_message_id?: string | null;
  message_id?: string | null;
  chat_id?: string | null;
  message_timestamp?: string | null;
  message_type: "text" | "template" | "interactive" | "image" | "document";
  body: string;
  template_name?: string | null;
  interactive_payload?: Record<string, unknown> | null;
  within_24h_window: boolean;
  status: "received" | "queued" | "sent" | "delivered" | "read" | "failed" | "simulated";
  error_message?: string | null;
  related_entity_type?: string | null;
  related_entity_id?: string | null;
  related_enquiry_id?: string | null;
  related_job_id?: string | null;
  related_rfq_id?: string | null;
  related_approval_id?: string | null;
  raw_payload?: Record<string, unknown> | null;
  created_at: string;
}

export interface AuditEvent {
  id: string;
  business_id: string;
  job_id?: string | null;
  actor_type:
    | "owner"
    | "sales_user"
    | "customer"
    | "supplier"
    | "sales_agent"
    | "planning_agent"
    | "inventory_agent"
    | "procurement_agent"
    | "approval_agent"
    | "system";
  actor_id?: string | null;
  action: string;
  entity_type: string;
  entity_id?: string | null;
  from_state?: string | null;
  to_state?: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface DatabaseState {
  businesses: Business[];
  users: AppUser[];
  whatsapp_connections: WhatsAppConnection[];
  customers: Customer[];
  suppliers: Supplier[];
  products: Product[];
  materials: Material[];
  inventory_items: InventoryItem[];
  inventory_transactions: InventoryTransaction[];
  enquiries: Enquiry[];
  jobs: Job[];
  bom_items: BomItem[];
  job_materials: JobMaterial[];
  purchase_requisitions: PurchaseRequisition[];
  purchase_requisition_items: PurchaseRequisitionItem[];
  rfqs: Rfq[];
  rfq_recipients: RfqRecipient[];
  supplier_quotations: SupplierQuotation[];
  quotation_revisions: QuotationRevision[];
  quotation_comparisons: QuotationComparison[];
  supplier_scores: SupplierScore[];
  approvals: Approval[];
  purchase_orders: PurchaseOrder[];
  purchase_order_items: PurchaseOrderItem[];
  goods_receipts: GoodsReceipt[];
  goods_receipt_items: GoodsReceiptItem[];
  invoices: Invoice[];
  invoice_matches: InvoiceMatch[];
  payments: Payment[];
  supplier_performance_events: SupplierPerformanceEvent[];
  follow_ups: FollowUp[];
  whatsapp_messages: WhatsAppMessage[];
  audit_events: AuditEvent[];
}
