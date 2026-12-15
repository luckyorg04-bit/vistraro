import { NextRequest, NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const context = await getAdminContext();
  if ("error" in context) return context.error;
  const { data, error } = await context.supabase.rpc("get_admin_booking_fee");
  if (error) return NextResponse.json({ error: "Unable to load platform booking fee." }, { status: 500 });
  return NextResponse.json({ bookingFeePaise: data, bookingFeeRupees: Number(data) / 100 });
}

export async function PATCH(request: NextRequest) {
  const context = await getAdminContext();
  if ("error" in context) return context.error;
  const body: unknown = await request.json().catch(() => null);
  const value = typeof body === "object" && body !== null && "bookingFeeRupees" in body
    ? Number(body.bookingFeeRupees) : NaN;
  if (!Number.isFinite(value) || value < 0 || value > 1000 || Math.round(value * 100) !== value * 100) {
    return NextResponse.json({ error: "Enter a valid fee from ₹0 to ₹1,000 (up to 2 decimal places)." }, { status: 400 });
  }
  const { data, error } = await context.supabase.rpc("admin_set_booking_fee", { p_fee_paise: Math.round(value * 100) });
  if (error) return NextResponse.json({ error: "Platform fee update failed. Confirm Super Admin access." }, { status: 400 });
  return NextResponse.json({ bookingFeePaise: data, bookingFeeRupees: Number(data) / 100 });
}
