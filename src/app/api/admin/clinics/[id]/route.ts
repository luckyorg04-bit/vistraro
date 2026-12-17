import { NextRequest, NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin-server";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const context = await getAdminContext();
  if ("error" in context) return context.error;
  const { id } = await params;
  const body: unknown = await request.json().catch(() => null);
  const value = typeof body === "object" && body !== null && "platformFeeRupees" in body ? Number(body.platformFeeRupees) : NaN;
  if (!Number.isFinite(value) || value < 0 || value > 1000 || Math.round(value * 100) !== value * 100) {
    return NextResponse.json({ error: "Enter a clinic platform fee from ₹0 to ₹1,000, up to 2 decimal places." }, { status: 400 });
  }
  const { data, error } = await context.supabase.rpc("admin_set_clinic_platform_fee", {
    p_clinic_id: id,
    p_fee_paise: Math.round(value * 100)
  });
  if (error) return NextResponse.json({ error: error.message || "Clinic fee update failed." }, { status: 400 });
  return NextResponse.json({ clinicId: id, platformFeeRupees: value, saved: data !== null });
}
