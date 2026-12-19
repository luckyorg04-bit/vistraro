import { NextRequest, NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin-server";

export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const context = await getAdminContext();
  if ("error" in context) return context.error;
  const { id } = await params;
  const { data: doctor, error: doctorError } = await context.supabase.from("doctors").select("id,consultation_fee_paise").eq("id", id).maybeSingle();
  if (doctorError || !doctor) return NextResponse.json({ error: "Doctor not found." }, { status: doctorError ? 500 : 404 });
  const feeMode = Number(doctor.consultation_fee_paise ?? 0) > 0 ? "percentage" : "fixed";
  const { data: rules, error } = await context.supabase.from("platform_fee_rules")
    .select("fee_mode,percentage_basis_points,fixed_fee_paise")
    .eq("doctor_id", id).eq("fee_mode", feeMode).eq("is_active", true).order("effective_from", { ascending: false }).limit(1);
  if (error) return NextResponse.json({ error: "Unable to load doctor platform fee." }, { status: 500 });
  const rule = rules?.[0];
  const value = !rule ? "" : feeMode === "percentage"
    ? String(Number(rule.percentage_basis_points ?? 0) / 100)
    : String(Number(rule.fixed_fee_paise ?? 0) / 100);
  return NextResponse.json({ feeMode, feeValue: value, consultationFeePaise: doctor.consultation_fee_paise });
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const context = await getAdminContext();
  if ("error" in context) return context.error;
  const { id } = await params;
  const body: unknown = await request.json().catch(() => null);
  const feeMode = typeof body === "object" && body !== null && "feeMode" in body ? body.feeMode : null;
  const feeValue = typeof body === "object" && body !== null && "feeValue" in body ? Number(body.feeValue) : NaN;
  if (feeMode !== "percentage" && feeMode !== "fixed") return NextResponse.json({ error: "Invalid fee type." }, { status: 400 });
  const max = feeMode === "percentage" ? 100 : 10000;
  if (!Number.isFinite(feeValue) || feeValue < 0 || feeValue > max || Math.round(feeValue * 100) !== feeValue * 100) {
    return NextResponse.json({ error: "Enter a valid fee value (maximum 2 decimal places)." }, { status: 400 });
  }
  const { data, error } = await context.supabase.rpc("admin_set_doctor_fee", {
    p_doctor_id: id, p_fee_mode: feeMode, p_fee_value: feeValue
  });
  if (error) return NextResponse.json({ error: error.message || "Doctor platform fee update failed." }, { status: 400 });
  return NextResponse.json({ result: data, feeMode, feeValue });
}
