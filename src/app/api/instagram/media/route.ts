import { NextRequest, NextResponse } from "next/server";
import { getInstagramSettings } from "@/lib/settings";
import { fetchInstagramMedia } from "@/lib/instagram";

export async function GET(request: NextRequest) {
  const settings = await getInstagramSettings(
    request.nextUrl.searchParams.get("account")
  );

  if (!settings.access_token) {
    return NextResponse.json(
      {
        media: [],
        error: "Connect your Instagram Access Token in Settings to load posts.",
      },
      { status: 200 }
    );
  }

  const result = await fetchInstagramMedia(settings, 24);
  if (!result.ok) {
    return NextResponse.json(
      { media: [], error: result.error || "Failed to fetch Instagram media" },
      { status: 400 }
    );
  }

  return NextResponse.json({ media: result.data ?? [] });
}
