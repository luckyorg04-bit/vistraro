import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const context = await getAdminContext();
  if ("error" in context) return context.error;
  const { supabase } = context;

  const [doctors, appointments, paidBookings, registrations, pendingDoctors, recentLogs] = await Promise.all([
    supabase.from("doctors").select("id", { count: "exact", head: true }),
    supabase.from("appointments").select("id", { count: "exact", head: true }),
    supabase.from("payments").select("metadata").eq("status", "paid").eq("purpose", "booking_fee"),
    supabase.from("payments").select("amount_paise").eq("status", "paid").eq("purpose", "doctor_registration"),
    supabase.from("doctors").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("admin_audit_logs").select("id,actor_user_id,action,target_table,target_id,metadata,created_at").order("created_at", { ascending: false }).limit(10)
  ]);

  // Analytics are derived from existing records; no schema or database mutation is required.
  const analyticsResult = await supabase.from("appointments")
    .select("patient_id,doctor_id,status,created_at,service_date,doctors(full_name,city)")
    .order("created_at", { ascending: false }).limit(5000);
  const analyticsRows = analyticsResult.error ? [] : analyticsResult.data ?? [];
  const datasets = [{ name: "doctors", result: doctors }, { name: "appointments", result: appointments }, { name: "booking payments", result: paidBookings }, { name: "doctor registrations", result: registrations }, { name: "pending doctors", result: pendingDoctors }, { name: "recent activity", result: recentLogs }];
  const failures = datasets.filter(({ result }) => result.error);
  if (failures.length) return NextResponse.json({ error: `Dashboard data unavailable: ${failures.map(({ name, result }) => `${name} (${result.error?.code ?? "query error"})`).join(", ")}.` }, { status: 500 });

  const bookingRevenuePaise = (paidBookings.data ?? []).reduce((sum, row) => sum + Number((row.metadata as Record<string, unknown> | null)?.platform_fee_paise ?? 0), 0);
  const registrationRevenuePaise = (registrations.data ?? []).reduce((sum, row) => sum + row.amount_paise, 0);
  const patientIds = new Set(analyticsRows.map((row: any) => row.patient_id).filter(Boolean));
  const statusCounts = analyticsRows.reduce((acc: Record<string, number>, row: any) => { const key = String(row.status ?? "unknown"); acc[key] = (acc[key] ?? 0) + 1; return acc; }, {});
  const doctorCounts = new Map<string, number>();
  const cityCounts = new Map<string, number>();
  const dayCounts = new Map<string, number>();
  for (const row of analyticsRows as any[]) {
    const doctor = row.doctors?.full_name || "Unknown doctor";
    const city = row.doctors?.city || "Not specified";
    doctorCounts.set(doctor, (doctorCounts.get(doctor) ?? 0) + 1);
    cityCounts.set(city, (cityCounts.get(city) ?? 0) + 1);
    const day = String(row.service_date || row.created_at || "").slice(0, 10);
    if (day) dayCounts.set(day, (dayCounts.get(day) ?? 0) + 1);
  }
  const topDoctors = [...doctorCounts].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([name,count])=>({name,count}));
  const topCities = [...cityCounts].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([name,count])=>({name,count}));
  const dailyBookings = [...dayCounts].sort((a,b)=>a[0].localeCompare(b[0])).slice(-7).map(([date,count])=>({date,count}));
  return NextResponse.json({
    doctors: doctors.count ?? 0,
    appointments: appointments.count ?? 0,
    patients: patientIds.size,
    appointmentStatusCounts: statusCounts,
    topDoctors,
    topCities,
    dailyBookings,
    pendingDoctors: pendingDoctors.count ?? 0,
    bookingRevenuePaise,
    registrationRevenuePaise,
    totalRevenuePaise: bookingRevenuePaise + registrationRevenuePaise,
    recentActivity: recentLogs.data ?? []
  });
}
