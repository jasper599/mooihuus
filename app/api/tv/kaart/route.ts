import { NextResponse } from "next/server";
import { tvTokenGeldig } from "@/lib/tvToken";
import { kaartPunten } from "@/lib/tvKaart";

export const dynamic = "force-dynamic";

// Kaartpunten voor het Max/Luyten-tv-dashboard (alleen x/y op de NL-kaart, geen adressen).
// GET /api/tv/kaart?k=<TV_DASHBOARD_TOKEN>&bron=luyten
export async function GET(req: Request) {
  const url = new URL(req.url);
  if (!tvTokenGeldig(url.searchParams.get("k"))) return new NextResponse("Not found", { status: 404 });
  const bron = url.searchParams.get("bron") || undefined;
  return NextResponse.json({ punten: kaartPunten(bron) }, { headers: { "Cache-Control": "no-store" } });
}
