import { NextRequest, NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin-server";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const context = await getAdminContext();
  if ("error" in context) return context.error;
  const { id } = await params;
  const body: unknown = await request.json().catch(() => null);
  const status = typeof body === "object" && body !== null && "status" in body ? body.status : null;
  if (status !== "active" && status !== "suspended" && status !== "blocked") {
    return NextResponse.json({ error: "Invalid patient status." }, { status: 400 });
  }
  const { data, error } = await context.supabase.from("patients")
    .update({ status }).eq("id", id).select("id,full_name,status").maybeSingle();
  if (error) return NextResponse.json({ error: "Patient status update failed." }, { status: 400 });
  if (!data) return NextResponse.json({ error: "Patient not found." }, { status: 404 });
  return NextResponse.json({ patient: data });
}
