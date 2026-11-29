-- ============================================================================
-- SME Anchor — Demo Seed Data
-- 1 furniture manufacturer, 1 owner, 1 sales user, 3 suppliers, 3 materials,
-- 1 customer, 1 active enquiry, 1 confirmed job, 1 material shortage,
-- 1 pending PR, 1 pending RFQ approval, 3 supplier quotations,
-- 1 pending supplier-selection approval, 1 pending PO approval.
-- ============================================================================

do $$
declare
  v_biz_id uuid := '11111111-1111-4111-8111-111111111111';
  v_owner_id uuid := '22222222-2222-4222-8222-222222222201';
  v_sales_id uuid := '22222222-2222-4222-8222-222222222202';
  v_wa_conn_id uuid := '33333333-3333-4333-8333-333333333301';
  v_cust_id uuid := '44444444-4444-4444-8444-444444444401';
  v_sup_a uuid := '55555555-5555-4555-8555-555555555501';
  v_sup_b uuid := '55555555-5555-4555-8555-555555555502';
  v_sup_c uuid := '55555555-5555-4555-8555-555555555503';
  v_sup_d uuid := '55555555-5555-4555-8555-555555555504';
  v_prod_id uuid := '66666666-6666-4666-8666-666666666601';
  v_prod_2 uuid := '66666666-6666-4666-8666-666666666602';
  v_prod_3 uuid := '66666666-6666-4666-8666-666666666603';
  v_prod_4 uuid := '66666666-6666-4666-8666-666666666604';
  v_prod_5 uuid := '66666666-6666-4666-8666-666666666605';
  v_prod_6 uuid := '66666666-6666-4666-8666-666666666606';
  v_mat_ply uuid := '77777777-7777-4777-8777-777777777701';
  v_mat_lam uuid := '77777777-7777-4777-8777-777777777702';
  v_mat_hinge uuid := '77777777-7777-4777-8777-777777777703';
  v_enq_id uuid := '88888888-8888-4888-8888-888888888801';
  v_job_id uuid := '99999999-9999-4999-8999-999999999901';
  v_pr_id uuid := 'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
  v_rfq_id uuid := 'bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
  v_rec_a uuid := 'ccccccc1-cccc-4ccc-8ccc-ccccccccccc1';
  v_rec_b uuid := 'ccccccc1-cccc-4ccc-8ccc-ccccccccccc2';
  v_rec_c uuid := 'ccccccc1-cccc-4ccc-8ccc-ccccccccccc3';
  v_q_a uuid := 'ddddddd1-dddd-4ddd-8ddd-ddddddddddd1';
  v_q_b uuid := 'ddddddd1-dddd-4ddd-8ddd-ddddddddddd2';
  v_q_c uuid := 'ddddddd1-dddd-4ddd-8ddd-ddddddddddd3';
  v_comp_id uuid := 'eeeeeee1-eeee-4eee-8eee-eeeeeeeeeee1';
  v_po_id uuid := 'fffffff1-ffff-4fff-8fff-fffffffffff1';
begin
  -- 1 Furniture Manufacturer
  insert into public.businesses (id, name, industry, gstin, city, state, address, owner_phone)
  values (
    v_biz_id,
    'TeakCraft Modular Furniture Pvt. Ltd.',
    'Wooden & Modular Office Furniture MSME',
    '27AABCT4829K1Z5',
    'Pune',
    'Maharashtra',
    'Plot B-14, Bhosari MIDC Sector 7, Pune 411026',
    '919876543210'
  ) on conflict (id) do nothing;

  -- 1 Owner & 1 Sales User
  insert into public.users (id, business_id, full_name, email, phone, role)
  values
    (v_owner_id, v_biz_id, 'Rajesh Kulkarni', 'rajesh@teakcraft.in', '919876543210', 'owner'),
    (v_sales_id, v_biz_id, 'Priya Deshmukh', 'priya@teakcraft.in', '919822334455', 'sales')
  on conflict (id) do nothing;

  -- WhatsApp connection
  insert into public.whatsapp_connections (id, business_id, phone_number_id, waba_id, display_phone_number, status, webhook_verified, last_webhook_at)
  values (v_wa_conn_id, v_biz_id, '100000000000001', '200000000000001', '+91 98765 43210', 'simulation', true, now())
  on conflict (id) do nothing;

  -- 1 Customer
  insert into public.customers (id, business_id, name, company_name, whatsapp_phone, email, city, gstin, last_inbound_at)
  values (
    v_cust_id, v_biz_id, 'Rohan Mehta', 'Apex CoWorking Spaces Pvt. Ltd.',
    '919811223344', 'rohan@apexcowork.in', 'Mumbai', '27AADCA9912M1Z2', now() - interval '2 hours'
  ) on conflict (id) do nothing;

  -- 4 Suppliers across 2 materials (plywood, laminate)
  insert into public.suppliers (id, business_id, name, contact_person, whatsapp_phone, email, city, distance_km, gstin, categories, reliability_score, past_experience_score, avg_lead_time_days, on_time_rate)
  values
    (v_sup_a, v_biz_id, 'Sahyadri Timber & Boards', 'Vikram Joshi', '919765432101', 'sales@sahyadritimber.in', 'Pune', 18, '27AABCS1111A1Z1', array['plywood','laminate'], 82, 80, 6, 84),
    (v_sup_b, v_biz_id, 'Deccan Plywood Depot', 'Imran Shaikh', '919765432102', 'quotes@deccanply.in', 'Chakan', 34, '27AABCD2222B1Z2', array['plywood','hardware'], 68, 70, 8, 72),
    (v_sup_c, v_biz_id, 'Precision Wood & Hardware Co.', 'Ananya Nair', '919765432103', 'orders@precisionwood.in', 'Pimpri-Chinchwad', 14, '27AABCP3333C1Z3', array['plywood','laminate','hardware'], 94, 92, 3, 95),
    (v_sup_d, v_biz_id, 'Kaveri Laminates & Boards', 'Karthik Subramanian', '919765432104', 'sales@kaverilaminates.in', 'Bhosari', 9, '27AABCK4444D1Z4', array['plywood','laminate'], 88, 86, 4, 89)
  on conflict (id) do nothing;

  -- 6 Furniture Products with images and Tamil captions
  insert into public.products (id, business_id, sku, name, category, description, tamil_caption, photo_url, unit_price, standard_lead_days, sample_available, sample_image_url, specs)
  values
    (v_prod_id, v_biz_id, 'TC-EXEC-DESK-01', 'Modular Teak Executive Workstation', 'Office Desks',
     '18mm BWR marine ply core with Burma Teak matte laminate, cable grommet & soft-close pedestal.',
     '18மிமீ BWR மரைன் பிளை மற்றும் பர்மா தேக்கு மேட் லேமினேட் எக்ஸிக்யூட்டிவ் மேசை.',
     '/products/teak-workstation.png', 14500, 12, true, '/products/teak-workstation.png',
     '{"dimensions":"1500x750x750mm","thickness":"18mm BWR","finish":"Burma Teak Matte"}'::jsonb),
    (v_prod_2, v_biz_id, 'TC-CONF-CRED-02', 'Modular Conference Credenza', 'Storage & Credenzas',
     '3-door conference credenza with acoustic slatted fascia and soft-close SS 304 hinges.',
     'சத்தம் குறைக்கும் ஸ்லாட்டட் முகப்பு மற்றும் SS 304 ஹிஞ்ச் கொண்ட 3-கதவு கிரெடன்சா.',
     '/products/conference-credenza.png', 16200, 10, true, '/products/conference-credenza.png',
     '{"dimensions":"1800x450x800mm","core":"18mm BWR","finish":"Walnut / Burma Teak Matte"}'::jsonb),
    (v_prod_3, v_biz_id, 'TC-ACOUSTIC-POD-03', 'Acoustic 2-Seater Meeting Pod', 'Pods & Booths',
     'Teak-framed privacy booth with acoustic felt panels and integrated power strip.',
     'தேக்கு பிரேம் மற்றும் ஒலி தடுப்பு பேனல் கொண்ட 2-நபர் மீட்டிங் பாட்.',
     '/products/ergonomic-pod.png', 34000, 14, true, '/products/ergonomic-pod.png',
     '{"dimensions":"1400x1100x2100mm","core":"18mm BWR + Felt","finish":"Natural Teak & Charcoal"}'::jsonb),
    (v_prod_4, v_biz_id, 'TC-BOARD-TBL-04', '8-Seater Boardroom Conference Table', 'Conference Tables',
     '2400mm BWR ply boardroom table with concealed wire raceway and brushed steel legs.',
     'மறைக்கப்பட்ட வயர் டிரே கொண்ட 8-நபர் தேக்கு கான்ஃபரன்ஸ் மேசை.',
     '/products/boardroom-table.png', 48500, 15, true, '/products/boardroom-table.png',
     '{"dimensions":"2400x1200x750mm","core":"25mm BWR","finish":"Burma Teak / Walnut"}'::jsonb),
    (v_prod_5, v_biz_id, 'TC-LOCKER-05', '6-Door Office Storage Locker', 'Storage & Credenzas',
     'Heavy-duty laminated office locker unit with numbered SS cam locks.',
     'வலுவான லேமினேட் மற்றும் SS பூட்டு கொண்ட 6-கதவு அலுவலக லாக்கர்.',
     '/products/storage-locker.png', 19800, 9, true, '/products/storage-locker.png',
     '{"dimensions":"900x450x1800mm","core":"18mm BWR","finish":"Frost White & Teak"}'::jsonb),
    (v_prod_6, v_biz_id, 'TC-RECEPT-06', 'Curved Teak Reception Counter', 'Reception & Front Office',
     'Modular front-office reception desk with LED cove strip and dual-tier top.',
     'LED விளக்கு மற்றும் இரட்டை அடுக்கு கொண்ட வளைந்த தேக்கு ரிசப்ஷன் கவுண்டர்.',
     '/products/reception-desk.png', 38000, 14, true, '/products/reception-desk.png',
     '{"dimensions":"2100x750x1050mm","core":"18mm BWR","finish":"Burma Teak Matte"}'::jsonb)
  on conflict (id) do nothing;

  -- 3 Materials
  insert into public.materials (id, business_id, code, name, category, unit, standard_unit_cost, reorder_level, hsn_code, gst_rate)
  values
    (v_mat_ply, v_biz_id, 'MAT-PLY-18', '18mm BWR Marine Plywood Sheet (8x4 ft)', 'plywood', 'sheet', 2400, 30, '4412', 18),
    (v_mat_lam, v_biz_id, 'MAT-TEAK-LAM', 'Burma Teak Matte Laminate (1mm)', 'laminate', 'sheet', 1150, 25, '3920', 18),
    (v_mat_hinge, v_biz_id, 'MAT-HINGE-SS', 'Soft-Close SS 304 Hinges', 'hardware', 'pcs', 145, 100, '8302', 18)
  on conflict (id) do nothing;

  -- Inventory levels (Plywood intentionally low to trigger shortage)
  insert into public.inventory_items (business_id, material_id, on_hand_qty, reserved_qty, incoming_qty, warehouse_location)
  values
    (v_biz_id, v_mat_ply, 18, 6, 0, 'Rack A-1 (Timber Bay)'),
    (v_biz_id, v_mat_lam, 80, 10, 0, 'Rack B-3 (Laminate)'),
    (v_biz_id, v_mat_hinge, 420, 40, 0, 'Bin C-2 (Hardware)')
  on conflict (business_id, material_id) do nothing;

  -- 1 Active Customer Enquiry
  insert into public.enquiries (id, business_id, customer_id, product_id, enquiry_code, status, raw_message, product_name, quantity, specifications, deadline, delivery_location, budget_inr, sample_requested, sample_sent, missing_fields, estimated_quote_inr)
  values (
    v_enq_id, v_biz_id, v_cust_id, v_prod_id, 'ENQ-2026-101', 'qualifying',
    'Hi, we need 40 Modular Teak Executive Workstations for our Bandra Pune-Mumbai hub next month.',
    'Modular Teak Executive Workstation', 40, '18mm BWR ply, Burma Teak matte finish, cable tray',
    current_date + 21, 'Bandra Kurla Complex, Mumbai', 580000, true, false,
    array['GST billing entity confirmation'], 580000
  ) on conflict (id) do nothing;

  -- 1 Confirmed Job
  insert into public.jobs (id, business_id, enquiry_id, customer_id, product_id, job_code, title, quantity, specifications, delivery_location, target_delivery_date, agreed_price_inr, status, production_start_date, production_end_date, timeline)
  values (
    v_job_id, v_biz_id, v_enq_id, v_cust_id, v_prod_id, 'JOB-2026-201',
    'Apex CoWorking — 25 Teak Executive Workstations', 25,
    '18mm BWR ply, Burma Teak matte finish, SS soft-close hinges',
    'Andheri East, Mumbai', current_date + 14, 362500, 'po_pending_approval',
    current_date + 4, current_date + 12,
    jsonb_build_array(
      jsonb_build_object('state','order_confirmed','timestamp',now() - interval '6 hours','actor','Rajesh Kulkarni','note','Order confirmed at INR 3,62,500'),
      jsonb_build_object('state','planning','timestamp',now() - interval '5 hours','actor','Planning Agent','note','Generated 3-item BOM'),
      jsonb_build_object('state','material_shortage_detected','timestamp',now() - interval '4 hours','actor','Inventory Agent','note','Shortage of 41 sheets of 18mm BWR Plywood'),
      jsonb_build_object('state','rfq_sent','timestamp',now() - interval '3 hours','actor','Procurement Agent','note','Dispatched RFQ-2026-401 to 3 suppliers'),
      jsonb_build_object('state','quotations_received','timestamp',now() - interval '1 hour','actor','Procurement Agent','note','3 supplier quotes received and ranked')
    )
  ) on conflict (id) do nothing;

  -- BOM Items for Job
  insert into public.bom_items (business_id, product_id, job_id, material_id, qty_per_unit, wastage_pct)
  values
    (v_biz_id, v_prod_id, v_job_id, v_mat_ply, 2.0, 6.0),
    (v_biz_id, v_prod_id, v_job_id, v_mat_lam, 2.0, 5.0),
    (v_biz_id, v_prod_id, v_job_id, v_mat_hinge, 6.0, 2.0);

  -- 1 Material Shortage detected on Job
  insert into public.job_materials (business_id, job_id, material_id, required_qty, available_atp_qty, reserved_qty, shortage_qty, status)
  values
    (v_biz_id, v_job_id, v_mat_ply, 53, 12, 6, 41, 'shortage'),
    (v_biz_id, v_job_id, v_mat_lam, 53, 70, 53, 0, 'sufficient'),
    (v_biz_id, v_job_id, v_mat_hinge, 153, 380, 153, 0, 'sufficient');

  -- 1 Pending PR
  insert into public.purchase_requisitions (id, business_id, job_id, pr_number, status, estimated_total_inr, required_by_date, justification)
  values (
    v_pr_id, v_biz_id, v_job_id, 'PR-2026-301', 'pending_approval', 98400, current_date + 4,
    'Shortage of 41 sheets of 18mm BWR Marine Plywood (ATP 12 vs Req 53)'
  ) on conflict (id) do nothing;

  insert into public.purchase_requisition_items (business_id, pr_id, material_id, shortage_qty, unit, estimated_unit_cost)
  values (v_biz_id, v_pr_id, v_mat_ply, 41, 'sheet', 2400);

  -- 1 Pending RFQ Approval
  insert into public.rfqs (id, business_id, job_id, pr_id, rfq_number, title, status, quote_deadline, delivery_city, notes)
  values (
    v_rfq_id, v_biz_id, v_job_id, v_pr_id, 'RFQ-2026-401',
    '41 Sheets 18mm BWR Marine Plywood (8x4 ft)', 'pending_approval',
    now() + interval '2 days', 'Pune', 'Require ISI 710 grade with moisture test certificate'
  ) on conflict (id) do nothing;

  insert into public.rfq_recipients (id, business_id, rfq_id, supplier_id, secure_token, token_expires_at, dispatch_status, sent_at)
  values
    (v_rec_a, v_biz_id, v_rfq_id, v_sup_a, 'tok-sahyadri-demo-001', now() + interval '7 days', 'quoted', now() - interval '3 hours'),
    (v_rec_b, v_biz_id, v_rfq_id, v_sup_b, 'tok-deccan-demo-002', now() + interval '7 days', 'quoted', now() - interval '3 hours'),
    (v_rec_c, v_biz_id, v_rfq_id, v_sup_c, 'tok-precision-demo-003', now() + interval '7 days', 'quoted', now() - interval '3 hours')
  on conflict (id) do nothing;

  -- 3 Supplier Quotations
  insert into public.supplier_quotations (id, business_id, rfq_id, rfq_recipient_id, supplier_id, status, items, subtotal_inr, freight_inr, tax_pct, tax_inr, total_landed_inr, moq_units, delivery_date, lead_time_days, payment_terms, submitted_via)
  values
    (v_q_a, v_biz_id, v_rfq_id, v_rec_a, v_sup_a, 'submitted', jsonb_build_array(jsonb_build_object('material_id',v_mat_ply,'qty',41,'unit_price',2450)), 100450, 1800, 18, 18405, 120655, 25, current_date + 6, 6, '50% advance, 50% on delivery', 'web_link'),
    (v_q_b, v_biz_id, v_rfq_id, v_rec_b, v_sup_b, 'submitted', jsonb_build_array(jsonb_build_object('material_id',v_mat_ply,'qty',50,'unit_price',2280)), 114000, 3200, 18, 21096, 138296, 50, current_date + 8, 8, '100% advance', 'web_link'),
    (v_q_c, v_biz_id, v_rfq_id, v_rec_c, v_sup_c, 'shortlisted', jsonb_build_array(jsonb_build_object('material_id',v_mat_ply,'qty',41,'unit_price',2320)), 95120, 950, 18, 17292.60, 113362.60, 20, current_date + 3, 3, '30 days credit', 'web_link')
  on conflict (id) do nothing;

  -- Quotation Comparison & Supplier Scores
  insert into public.quotation_comparisons (id, business_id, rfq_id, job_id, recommended_supplier_id, recommended_quotation_id, weights, summary)
  values (
    v_comp_id, v_biz_id, v_rfq_id, v_job_id, v_sup_c, v_q_c,
    '{"price":0.35,"delivery":0.25,"moq":0.10,"reliability":0.15,"distance":0.05,"experience":0.10}'::jsonb,
    'Precision Wood & Hardware Co. ranks #1 (95.4/100): lowest landed cost INR 1,13,362.60, fastest 3-day delivery, MOQ 20 <= 41 required, 94% reliability.'
  ) on conflict (id) do nothing;

  insert into public.supplier_scores (business_id, comparison_id, supplier_id, quotation_id, price_score, delivery_score, moq_score, reliability_score, distance_score, experience_score, total_weighted_score, rank, rationale)
  values
    (v_biz_id, v_comp_id, v_sup_c, v_q_c, 100, 100, 100, 94, 96, 92, 97.10, 1, 'Lowest total landed cost, 3-day delivery, closest (14km)'),
    (v_biz_id, v_comp_id, v_sup_a, v_q_a, 91, 68, 95, 82, 88, 80, 82.55, 2, 'Good local backup, 6-day lead time'),
    (v_biz_id, v_comp_id, v_sup_b, v_q_b, 74, 52, 60, 68, 65, 70, 65.35, 3, 'Higher MOQ (50) forces over-ordering and 8-day delay');

  -- Draft Purchase Order
  insert into public.purchase_orders (id, business_id, job_id, rfq_id, quotation_id, supplier_id, po_number, status, subtotal_inr, freight_inr, tax_inr, total_inr, expected_delivery_date, payment_terms)
  values (
    v_po_id, v_biz_id, v_job_id, v_rfq_id, v_q_c, v_sup_c, 'PO-2026-501', 'pending_approval',
    95120, 950, 17292.60, 113362.60, current_date + 3, '30 days credit'
  ) on conflict (id) do nothing;

  insert into public.purchase_order_items (business_id, po_id, material_id, quantity, unit, unit_price_inr, line_total_inr)
  values (v_biz_id, v_po_id, v_mat_ply, 41, 'sheet', 2320, 95120);

  -- 4 Pending Approvals required by demo seed spec:
  -- 1 pending PR, 1 pending RFQ approval, 1 pending supplier-selection approval, 1 pending PO approval
  insert into public.approvals (business_id, job_id, approval_type, entity_type, entity_id, title, summary, recommended_action, status, idempotency_key)
  values
    (v_biz_id, v_job_id, 'purchase_requisition', 'purchase_requisitions', v_pr_id,
     'Approve PR-2026-301 (41 Marine Plywood Sheets)',
     'Shortage of 41 sheets of 18mm BWR Marine Plywood detected for JOB-2026-201. Est. INR 98,400.',
     'Approve PR & raise RFQ', 'pending', 'seed-pr-' || v_pr_id),
    (v_biz_id, v_job_id, 'rfq_send', 'rfqs', v_rfq_id,
     'Approve Sending RFQ-2026-401 to 3 Suppliers',
     'Dispatch WhatsApp RFQ links to Sahyadri Timber, Deccan Plywood, and Precision Wood.',
     'Send WhatsApp RFQs', 'pending', 'seed-rfq-' || v_rfq_id),
    (v_biz_id, v_job_id, 'supplier_selection', 'quotation_comparisons', v_comp_id,
     'Approve Supplier C (Precision Wood & Hardware Co.)',
     'Ranked #1 (97.1/100) — INR 1,13,362.60 landed, 3-day delivery, MOQ 20.',
     'Select Precision Wood & draft PO', 'pending', 'seed-sup-sel-' || v_comp_id),
    (v_biz_id, v_job_id, 'purchase_order', 'purchase_orders', v_po_id,
     'Approve Draft PO-2026-501 to Precision Wood',
     '41 sheets x INR 2,320 + Freight INR 950 + 18% GST = INR 1,13,362.60.',
     'Approve & send PO via WhatsApp', 'pending', 'seed-po-' || v_po_id)
  on conflict (idempotency_key) do nothing;

  -- Follow-up & sample WhatsApp messages
  insert into public.follow_ups (business_id, entity_type, entity_id, recipient_phone, recipient_name, scheduled_for, message_text, status)
  values (
    v_biz_id, 'enquiry', v_enq_id, '919811223344', 'Rohan Mehta',
    now() + interval '4 hours',
    'Namaste Rohan ji, checking in on your feedback for the Burma Teak Executive Workstation sample & GST details for ENQ-2026-101.',
    'scheduled'
  );

  insert into public.whatsapp_messages (business_id, direction, counterparty_phone, counterparty_role, message_type, body, within_24h_window, status, related_entity_type, related_entity_id)
  values
    (v_biz_id, 'inbound', '919811223344', 'customer', 'text', 'Hi, we need 40 Modular Teak Executive Workstations for our Bandra hub next month. Can you share specs and sample?', true, 'received', 'enquiries', v_enq_id),
    (v_biz_id, 'outbound', '919811223344', 'customer', 'text', 'Namaste Rohan ji! Thank you for contacting TeakCraft Modular Furniture. We can craft 40 Executive Teak Workstations (18mm BWR ply + Burma Teak finish). Could you confirm delivery floor access & GSTIN for billing?', true, 'delivered', 'enquiries', v_enq_id);

  insert into public.audit_events (business_id, job_id, actor_type, actor_id, action, entity_type, entity_id, from_state, to_state, details)
  values
    (v_biz_id, v_job_id, 'system', 'seed', 'seed_initialized', 'jobs', v_job_id, null, 'po_pending_approval', '{"note":"Demo seed initialized"}'::jsonb);
end;
$$;
