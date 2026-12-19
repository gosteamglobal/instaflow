import { NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      supabaseConfigured: false,
      schemaReady: false,
      message:
        "Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local",
    });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from("automations")
      .select("id", { head: true, count: "exact" });

    if (error) {
      return NextResponse.json({
        supabaseConfigured: true,
        schemaReady: false,
        message: `Database table check failed: ${error.message}. Run supabase/migrations/001_init.sql in Supabase SQL Editor.`,
      });
    }

    return NextResponse.json({
      supabaseConfigured: true,
      schemaReady: true,
      message: "Connected and ready",
    });
  } catch (err) {
    return NextResponse.json({
      supabaseConfigured: true,
      schemaReady: false,
      message: err instanceof Error ? err.message : "Unknown database error",
    });
  }
}
