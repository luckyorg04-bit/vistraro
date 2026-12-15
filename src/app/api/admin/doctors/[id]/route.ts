import { NextRequest, NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin-server";

const allowed = ["verified", "rejected", "suspended", "active", "blocked"] as const;

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const context = await getAdminContext();
  if ("error" in context) return context.error;
  const { id } = await params;
  const { data: doctor, error: doctorError } = await context.supabase.from("doctors").select("*").eq("id", id).maybeSingle();
  if (doctorError) return NextResponse.json({ error: "Unable to load doctor application." }, { status: 500 });
  if (!doctor) return NextResponse.json({ error: "Doctor not found." }, { status: 404 });
  const [clinics, documents, schedules, holidays, appointments] = await Promise.all([
    context.supabase.from("clinics").select("*").eq("doctor_id", id).order("created_at", { ascending: true }),
    context.supabase.from("doctor_documents").select("id,document_type,storage_path,original_file_name,review_status,created_at").eq("doctor_id", id).order("created_at", { ascending: true }),
    context.supabase.from("doctor_schedules").select("*").eq("doctor_id", id).order("weekday", { ascending: true }),
    context.supabase.from("doctor_holidays").select("*").eq("doctor_id", id).order("holiday_date", { ascending: true }),
    context.supabase.from("appointments").select("id,booking_code,starts_at,status,token_number,consultation_fee_paise,booking_fee_paise").eq("doctor_id", id).order("starts_at", { ascending: false }).limit(50)
  ]);
  if ([clinics, documents, schedules, holidays, appointments].some((r) => r.error)) return NextResponse.json({ error: "Some doctor application details could not be loaded." }, { status: 500 });
  const docs = await Promise.all((documents.data ?? []).map(async (doc) => {
    const { data } = await context.supabase.storage.from("doctor-verification").createSignedUrl(doc.storage_path, 300);
    return { ...doc, signedUrl: data?.signedUrl ?? null };
  }));
  return NextResponse.json({ doctor, clinics: clinics.data ?? [], documents: docs, schedules: schedules.data ?? [], holidays: holidays.data ?? [], appointments: appointments.data ?? [] });
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const context = await getAdminContext();
  if ("error" in context) return context.error;
  const { id } = await params;
  const body: unknown = await request.json().catch(() => null);
  const status = typeof body === "object" && body !== null && "status" in body ? body.status : null;
  const rejectionReason = typeof body === "object" && body !== null && "rejectionReason" in body && typeof body.rejectionReason === "string" ? body.rejectionReason.trim().slice(0, 1000) : null;
  if (typeof status !== "string" || !allowed.includes(status as typeof allowed[number])) return NextResponse.json({ error: "Invalid doctor status." }, { status: 400 });
  const update: { status: typeof allowed[number]; rejection_reason?: string | null } = { status: status as typeof allowed[number], rejection_reason: status === "rejected" ? rejectionReason || "Application rejected by platform administrator." : null };
  const { data, error } = await context.supabase.from("doctors").update(update).eq("id", id).select("id,full_name,status,rejection_reason").maybeSingle();
  if (error) return NextResponse.json({ error: "Doctor status update failed." }, { status: 400 });
  if (!data) return NextResponse.json({ error: "Doctor not found." }, { status: 404 });
  return NextResponse.json({ doctor: data });
}
