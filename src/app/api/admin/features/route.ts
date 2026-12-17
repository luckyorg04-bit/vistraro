import { NextRequest, NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const context = await getAdminContext();
  if ("error" in context) return context.error;
  const { data, error } = await context.supabase.from("platform_features")
    .select("feature_key,title,description,enabled,sort_order,updated_at")
    .order("sort_order", { ascending: true });
  if (error) return NextResponse.json({ error: "Unable to load platform feature controls. Apply the feature migration first." }, { status: 500 });
  return NextResponse.json({ features: data ?? [] });
}

export async function PATCH(request: NextRequest) {
  const context = await getAdminContext();
  if ("error" in context) return context.error;
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const featureKey = "feature_key" in body ? String(body.feature_key) : "";
  const enabled = "enabled" in body ? body.enabled : undefined;
  if (!/^[a-z_]{2,64}$/.test(featureKey) || typeof enabled !== "boolean") {
    return NextResponse.json({ error: "A valid feature key and enabled boolean are required." }, { status: 400 });
  }
  const { data, error } = await context.supabase.from("platform_features")
    .update({ enabled, updated_at: new Date().toISOString() })
    .eq("feature_key", featureKey)
    .select("feature_key,title,description,enabled,sort_order,updated_at")
    .maybeSingle();
  if (error || !data) return NextResponse.json({ error: "Feature setting could not be saved." }, { status: 400 });
  return NextResponse.json({ feature: data });
}
