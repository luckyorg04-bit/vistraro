import { NextRequest, NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin-server";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const context = await getAdminContext();
  if ("error" in context) return context.error;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Invalid settlement request." }, { status: 400 });
  const body: unknown = await request.json().catch(() => null);
  const status = typeof body === "object" && body !== null && "status" in body ? body.status : null;
  const reference = typeof body === "object" && body !== null && "paymentReference" in body && typeof body.paymentReference === "string" ? body.paymentReference.trim().slice(0, 160) : "";
  const adminNote = typeof body === "object" && body !== null && "adminNote" in body && typeof body.adminNote === "string" ? body.adminNote.trim().slice(0, 1000) : "";
  if (!["processing", "paid", "rejected"].includes(String(status))) return NextResponse.json({ error: "Invalid settlement status." }, { status: 400 });
  const { data, error } = await context.supabase.rpc("admin_process_doctor_settlement", {
    p_request_id: id, p_status: status, p_payment_reference: reference || null, p_admin_note: adminNote || null
  });
  if (error) return NextResponse.json({ error: error.message || "Settlement update failed." }, { status: 400 });
  return NextResponse.json({ result: data });
}
