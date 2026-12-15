// Safe-to-expose Supabase publishable configuration. Never put a service-role key here.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://eqyqzeddluswugacvuhj.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "sb_publishable_eC7-gldmv4Onr1KhRzLYnA_3P73h8T4";
