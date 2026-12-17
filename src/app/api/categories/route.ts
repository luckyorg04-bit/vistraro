import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/supabase-config";
export const dynamic="force-dynamic";
export async function GET(){if(!SUPABASE_URL||!SUPABASE_PUBLISHABLE_KEY)return NextResponse.json({error:"Supabase is not configured."},{status:503});const db=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY);const {data,error}=await db.from("business_categories").select("id,slug,name,description,sort_order,profile_fields,required_documents").eq("is_active",true).order("sort_order");if(error)return NextResponse.json({error:"Unable to load business categories."},{status:500});return NextResponse.json({categories:data??[]});}