import { NextRequest, NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin-server";

const allowed = ["pending", "confirmed", "completed", "cancelled", "no_show"] as const;

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const context = await getAdminContext();
  if ("error" in context) return context.error;
  const { id } = await params;
  const body: unknown = await request.json().catch(() => null);
  const status = typeof body === "object" && body !== null && "status" in body ? body.status : null;
  if (typeof status !== "string" || !allowed.includes(status as typeof allowed[number])) {
    return NextResponse.json({ error: "Invalid appointment status." }, { status: 400 });
  }
  const { data, error } = await context.supabase.from("appointments")
    .update({ status }).eq("id", id).select("id,booking_code,status").maybeSingle();
  if (error) return NextResponse.json({ error: "Appointment update failed." }, { status: 400 });
  if (!data) return NextResponse.json({ error: "Appointment not found." }, { status: 404 });
  return NextResponse.json({ appointment: data });
}
