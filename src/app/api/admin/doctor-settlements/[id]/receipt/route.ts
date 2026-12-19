import { NextRequest, NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin-server";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const context = await getAdminContext();
  if ("error" in context) return context.error;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Invalid settlement request." }, { status: 400 });
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose a receipt image." }, { status: 400 });
  const extensions: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
  const ext = extensions[file.type];
  if (!ext) return NextResponse.json({ error: "Receipt must be JPG, PNG or WebP." }, { status: 400 });
  if (file.size < 1 || file.size > 5 * 1024 * 1024) return NextResponse.json({ error: "Receipt image must be 5 MB or smaller." }, { status: 400 });
  const path = `${id}/receipt-${Date.now()}.${ext}`;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { error: uploadError } = await context.supabase.storage.from("doctor-settlement-receipts").upload(path, bytes, {
    contentType: file.type, upsert: true
  });
  if (uploadError) return NextResponse.json({ error: uploadError.message || "Receipt upload failed." }, { status: 400 });
  const { data, error } = await context.supabase.rpc("admin_set_settlement_receipt_path", {
    p_request_id: id, p_receipt_path: path
  });
  if (error) return NextResponse.json({ error: error.message || "Receipt could not be attached to the settlement." }, { status: 400 });
  const { data: signed } = await context.supabase.storage.from("doctor-settlement-receipts").createSignedUrl(path, 300);
  return NextResponse.json({ receipt: data, receiptUrl: signed?.signedUrl ?? null });
}
