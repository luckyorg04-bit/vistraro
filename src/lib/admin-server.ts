import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/supabase-config";

export async function getAdminContext() {
  const url = SUPABASE_URL;
  const key = SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    return { error: NextResponse.json({ error: "Supabase is not configured." }, { status: 503 }) } as const;
  }
  const cookieStore = await cookies();
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(values: { name: string; value: string; options?: any }[]) {
        try { values.forEach(({ name, value, options }) => cookieStore.set(name, value, options)); }
        catch { /* Server Components cannot always mutate cookies. */ }
      }
    }
  });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { error: NextResponse.json({ error: "Authentication required." }, { status: 401 }) } as const;
  const { data: isAdmin, error: roleError } = await supabase.rpc("is_vistraro_super_admin");
  if (roleError || isAdmin !== true) return { error: NextResponse.json({ error: "Super Admin access required." }, { status: 403 }) } as const;
  return { supabase, user } as const;
}
