// Safe-to-expose Supabase publishable configuration. Never put a service-role key here.
const configuredKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const isValidPublicKey = configuredKey.startsWith("sb_publishable_") || configuredKey.startsWith("eyJ");
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.startsWith("https://") ? process.env.NEXT_PUBLIC_SUPABASE_URL : "https://eqyqzeddluswugacvuhj.supabase.co";
// Hostinger currently injects a template placeholder (YOUR_SUPAB...), so reject it and use the project's real publishable key.
export const SUPABASE_PUBLISHABLE_KEY = isValidPublicKey ? configuredKey : "sb_publishable_eC7-gldmv4Onr1KhRzLYnA_3P73h8T4";
