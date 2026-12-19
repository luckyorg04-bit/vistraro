import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const context = await getAdminContext();
  if ("error" in context) return context.error;
  const { supabase } = context;

  const since = new Date(); since.setDate(since.getDate() - 6); since.setHours(0,0,0,0);
  const [doctors, patients, appointments, recentAppointments, paidBookings, registrations, pendingDoctors, recentLogs] = await Promise.all([
    supabase.from("doctors").select("id", { count: "exact", head: true }),
    supabase.from("patients").select("id", { count: "exact", head: true }),
    supabase.from("appointments").select("id", { count: "exact", head: true }),
    supabase.from("appointments").select("created_at").gte("created_at", since.toISOString()),
    supabase.from("payments").select("metadata").eq("status", "paid").eq("purpose", "booking_fee"),
    supabase.from("payments").select("amount_paise").eq("status", "paid").eq("purpose", "doctor_registration"),
    supabase.from("doctors").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("admin_audit_logs").select("id,actor_user_id,action,target_table,target_id,metadata,created_at").order("created_at", { ascending: false }).limit(10)
  ]);

  const datasets = [{ name: "doctors", result: doctors }, { name: "patients", result: patients }, { name: "appointments", result: appointments }, { name: "weekly appointments", result: recentAppointments }, { name: "booking payments", result: paidBookings }, { name: "doctor registrations", result: registrations }, { name: "pending doctors", result: pendingDoctors }, { name: "recent activity", result: recentLogs }];
  const failures = datasets.filter(({ result }) => result.error);
  if (failures.length) return NextResponse.json({ error: `Dashboard data unavailable: ${failures.map(({ name, result }) => `${name} (${result.error?.code ?? "query error"})`).join(", ")}.` }, { status: 500 });

  const bookingRevenuePaise = (paidBookings.data ?? []).reduce((sum, row) => sum + Number((row.metadata as Record<string, unknown> | null)?.platform_fee_paise ?? 0), 0);
  const registrationRevenuePaise = (registrations.data ?? []).reduce((sum, row) => sum + row.amount_paise, 0);
  const daily = new Map<string,number>();
  for (let offset=0; offset<7; offset++) { const day=new Date(since); day.setDate(since.getDate()+offset); daily.set(day.toISOString().slice(0,10),0); }
  for (const row of recentAppointments.data ?? []) { const day=String(row.created_at).slice(0,10); if(daily.has(day)) daily.set(day,(daily.get(day)??0)+1); }
  const weeklyAppointments=Array.from(daily.entries()).map(([date,count])=>({date,count}));
  return NextResponse.json({
    doctors: doctors.count ?? 0,
    patients: patients.count ?? 0,
    appointments: appointments.count ?? 0,
    pendingDoctors: pendingDoctors.count ?? 0,
    bookingRevenuePaise,
    registrationRevenuePaise,
    totalRevenuePaise: bookingRevenuePaise + registrationRevenuePaise,
    weeklyAppointments,
    recentActivity: recentLogs.data ?? []
  });
}
