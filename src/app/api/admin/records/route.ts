import { NextRequest, NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin-server";

const tables = {
  doctors: "id,full_name,email,phone,specialty,registration_number,status,created_at",
  patients: "id,full_name,email,phone,city,date_of_birth,status,created_at",
  appointments: "id,booking_code,patient_id,doctor_id,clinic_id,starts_at,service_date,token_number,status,booking_fee_paise,created_at,doctors(full_name)",
  payments: "id,appointment_id,doctor_id,purpose,amount_paise,currency,status,provider_order_id,provider_payment_id,created_at",
  "doctor-settlements": "id,doctor_id,amount_paise,status,payout_details_snapshot,payment_reference,admin_note,receipt_path,requested_at,processed_at,doctors(full_name,phone,email)",
  notifications: "id,title,body,category,priority,read_at,created_at,data,recipient_role",
  activity: "id,actor_user_id,action,target_table,target_id,metadata,created_at"
} as const;

export async function GET(request: NextRequest) {
  const context = await getAdminContext();
  if ("error" in context) return context.error;
  const type = request.nextUrl.searchParams.get("type") as keyof typeof tables | null;
  if (!type || !(type in tables)) return NextResponse.json({ error: "Unknown record type." }, { status: 400 });
  const limit = Math.min(Math.max(Number(request.nextUrl.searchParams.get("limit") ?? 100), 1), 200);
  const query = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  const table = type === "activity" ? "admin_audit_logs" : type === "doctor-settlements" ? "doctor_settlement_requests" : type === "notifications" ? "platform_notifications" : type;
  // The selected columns and table are validated against the allowlist above.
  // Supabase generated union types become excessively complex for this dynamic query.
  const db = context.supabase as any;
  let builder: any = db.from(table).select(tables[type]).order(type === "doctor-settlements" ? "requested_at" : type === "appointments" ? "service_date" : "created_at", { ascending: false }).limit(limit);
  if (type === "notifications") builder = builder.eq("recipient_role", "admin");

  if (query) {
    const searchable: Partial<Record<keyof typeof tables, string>> = {
      doctors: "full_name", patients: "full_name", appointments: "booking_code", payments: "purpose", "doctor-settlements": "status", notifications: "title", activity: "action"
    };
    const column = searchable[type];
    if (column) builder = builder.ilike(column, `%${query.replace(/[%_,]/g, " ")}%`);
  }
  const { data, error } = await builder;
  if (error) return NextResponse.json({ error: `Unable to load ${type.replaceAll("-", " ")} records.`, code: error.code ?? null }, { status: 500 });
  if (type === "doctor-settlements") {
    const withReceipts = await Promise.all((data ?? []).map(async (row: any) => {
      if (!row.receipt_path) return { ...row, receipt_url: null };
      const { data: signed } = await context.supabase.storage.from("doctor-settlement-receipts").createSignedUrl(row.receipt_path, 300);
      return { ...row, receipt_url: signed?.signedUrl ?? null };
    }));
    return NextResponse.json({ records: withReceipts });
  }
  return NextResponse.json({ records: data ?? [] });
}
