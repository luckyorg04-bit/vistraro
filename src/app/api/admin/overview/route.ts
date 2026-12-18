import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const context = await getAdminContext();
  if ("error" in context) return context.error;
  const { supabase } = context;

  const [doctors, businesses, patients, appointments, paidBookings, registrations, pendingDoctors, pendingBusinesses, recentLogs] = await Promise.all([
    supabase.from("doctors").select("id", { count: "exact", head: true }),
    supabase.from("business_accounts").select("id", { count: "exact", head: true }),
    supabase.from("patients").select("id", { count: "exact", head: true }),
    supabase.from("appointments").select("id", { count: "exact", head: true }),
    supabase.from("payments").select("metadata").eq("status", "paid").eq("purpose", "booking_fee"),
    supabase.from("payments").select("amount_paise").eq("status", "paid").eq("purpose", "doctor_registration"),
    supabase.from("doctors").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("business_accounts").select("id", { count: "exact", head: true }).eq("verification_status", "pending"),
    supabase.from("admin_audit_logs").select("id,actor_user_id,action,target_table,target_id,metadata,created_at").order("created_at", { ascending: false }).limit(10)
  ]);

  const datasets = [
    ["doctors", doctors], ["business_accounts", businesses], ["patients", patients],
    ["appointments", appointments], ["paid_booking_payments", paidBookings],
    ["doctor_registration_payments", registrations], ["pending_doctors", pendingDoctors],
    ["pending_business_accounts", pendingBusinesses], ["admin_audit_logs", recentLogs]
  ] as const;
  const failedDatasets = datasets.filter(([, result]) => result.error).map(([name]) => name);
  if (failedDatasets.length) {
    console.error("[admin/overview] Dataset query failures:", failedDatasets);
    return NextResponse.json({
      error: `Dashboard data unavailable: ${failedDatasets.join(", ")}.`,
      failedDatasets
    }, { status: 500 });
  }

  const bookingRevenuePaise = (paidBookings.data ?? []).reduce((sum, row) => sum + Number((row.metadata as Record<string, unknown> | null)?.platform_fee_paise ?? 0), 0);
  const registrationRevenuePaise = (registrations.data ?? []).reduce((sum, row) => sum + row.amount_paise, 0);
  return NextResponse.json({
    doctors: doctors.count ?? 0,
    businesses: businesses.count ?? 0,
    pendingBusinesses: pendingBusinesses.count ?? 0,
    patients: patients.count ?? 0,
    appointments: appointments.count ?? 0,
    pendingDoctors: pendingDoctors.count ?? 0,
    bookingRevenuePaise,
    registrationRevenuePaise,
    totalRevenuePaise: bookingRevenuePaise + registrationRevenuePaise,
    recentActivity: recentLogs.data ?? []
  });
}
