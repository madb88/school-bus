import { NextResponse } from "next/server";
import { APP_VERSION } from "@/lib/app-version";

export const runtime = "nodejs";

/**
 * Lightweight liveness for Railway healthchecks.
 * No Redis / backend / schedule API — a 200 means the Next process is up.
 */
export async function GET() {
  return NextResponse.json(
    { ok: true, version: APP_VERSION },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
