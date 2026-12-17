import { NextRequest, NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin-server";

const tables = {
  doctors: "id,full_name,email,phone,specialty,registration_number,status,cashfree_vendor_status,cashfree_vendor_upi_masked,cashfree_vendor_schedule_id,created_at",
  professionals: "id,name,category,status,record_type,created_at",
  patients: "id,full_name,phone,city,status,created_at",
  appointments: "id,booking_code,patient_id,doctor_id,clinic_id,starts_at,token_number,status,booking_fee_paise,created_at",
  clinics: "id,name,doctor_id,address,city,booking_mode,payment_collection_mode,slot_minutes,opening_time,closing_time,is_active,created_at",
  payments: "id,appointment_id,doctor_id,purpose,amount_paise,currency,status,split_status,split_vendor_amount_paise,split_platform_amount_paise,split_reference,split_error,split_attempted_at,provider_order_id,provider_payment_id,created_at",
  settlements: "id,settlement_id,vendor_id,status,settlement_amount_paise,vendor_transaction_amount_paise,utr,payment_from,payment_till,settled_on,event_time,created_at",
  activity: "id,actor_user_id,action,target_table,target_id,metadata,created_at",
  business_accounts: "id,display_name,category_id,account_kind,phone,email,verification_status,account_status,created_at"
} as const;

export async function GET(request: NextRequest) {
  const context = await getAdminContext();
  if ("error" in context) return context.error;
  const type = request.nextUrl.searchParams.get("type") as keyof typeof tables | null;
  if (!type || !(type in tables)) return NextResponse.json({ error: "Unknown record type." }, { status: 400 });
  const limit = Math.min(Math.max(Number(request.nextUrl.searchParams.get("limit") ?? 100), 1), 200);
  const query = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (type === "professionals") {
    const [medical, business] = await Promise.all([
      context.supabase.from("doctors").select("id,full_name,email,phone,specialty,status,created_at").order("created_at", { ascending: false }).limit(limit),
      context.supabase.from("business_accounts").select("id,display_name,email,phone,account_kind,verification_status,account_status,created_at,business_categories(name)").order("created_at", { ascending: false }).limit(limit)
    ]);
    if (medical.error || business.error) return NextResponse.json({ error: "Unable to load professional accounts." }, { status: 500 });
    const rows = [
      ...(medical.data ?? []).map((x) => ({ id:x.id, name:x.full_name, email:x.email, phone:x.phone, category:x.specialty || "Medical professional", status:x.status, record_type:"medical", account_type:"Professional", created_at:x.created_at })),
      ...(business.data ?? []).map((x) => ({ id:x.id, name:x.display_name, email:x.email, phone:x.phone, category:(x.business_categories as any)?.name || "Business", status:x.verification_status, account_type:x.account_kind, record_type:"business", account_status:x.account_status, created_at:x.created_at }))
    ].filter((x) => !query || [x.name,x.email,x.phone,x.category].some(v => String(v ?? "").toLowerCase().includes(query.toLowerCase())));
    rows.sort((a,b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    return NextResponse.json({ records: rows.slice(0, limit) });
  }
  const table = type === "activity" ? "admin_audit_logs" : type === "settlements" ? "cashfree_vendor_settlements" : type;
  // The selected columns and table are validated against the allowlist above.
  // Supabase generated union types become excessively complex for this dynamic query.
  const db = context.supabase as any;
  let builder: any = db.from(table).select(tables[type]).order("created_at", { ascending: false }).limit(limit);

  if (query) {
    const searchable: Partial<Record<keyof typeof tables, string>> = {
      doctors: "full_name", patients: "full_name", appointments: "booking_code",
      clinics: "name", payments: "purpose", settlements: "settlement_id", activity: "action"
    };
    const column = searchable[type];
    if (column) builder = builder.ilike(column, `%${query.replace(/[%_,]/g, " ")}%`);
  }
  const { data, error } = await builder;
  if (error) return NextResponse.json({ error: "Unable to load records." }, { status: 500 });
  return NextResponse.json({ records: data ?? [] });
}
