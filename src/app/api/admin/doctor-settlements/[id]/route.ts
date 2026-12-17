import { NextRequest, NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin-server";

export const dynamic = "force-dynamic";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const context = await getAdminContext();
  if ("error" in context) return context.error;
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid settlement request ID." }, { status: 400 });
  }
  const body: unknown = await request.json().catch(() => null);
  const value = typeof body === "object" && body !== null ? body as Record<string, unknown> : {};
  const status = typeof value.status === "string" ? value.status : "";
  const paymentReference = typeof value.paymentReference === "string" ? value.paymentReference.trim().slice(0, 160) : "";
  const adminNote = typeof value.adminNote === "string" ? value.adminNote.trim().slice(0, 1000) : null;
  if (!["processing", "paid", "rejected"].includes(String(status))) {
    return NextResponse.json({ error: "Invalid settlement status." }, { status: 400 });
  }
  if (status === "paid" && !paymentReference) {
    return NextResponse.json({ error: "Enter the UPI / bank transfer reference before marking this request Paid." }, { status: 400 });
  }
  const { data, error } = await context.supabase.rpc("admin_process_doctor_settlement", {
    p_request_id: id,
    p_status: status,
    p_payment_reference: paymentReference || null,
    p_admin_note: adminNote
  });
  if (error) return NextResponse.json({ error: error.message || "Settlement update failed." }, { status: 400 });
  return NextResponse.json({ settlement: data });
}
