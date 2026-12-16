import { NextResponse } from "next/server";
import { guusDagoverzicht } from "@/lib/guus-overzicht";
import { volglijstVandaag } from "@/lib/volglijst";
import { getSocialPosts } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Kort Mooihuus-dagoverzicht voor Max: hij haalt dit 's ochtends op en neemt de
// ene zin ("kort") mee in zijn briefing voor Jasper. Afgeschermd met CRON_SECRET.
function geautoriseerd(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true;
  const url = new URL(req.url);
  const key = url.searchParams.get("key") || req.headers.get("x-cron-key");
  return key === secret;
}

export async function GET(req: Request) {
  if (!geautoriseerd(req)) {
    return NextResponse.json({ ok: false, error: "Niet geautoriseerd." }, { status: 403 });
  }
  const url = new URL(req.url);
  const uren = Math.min(96, Math.max(1, Number(url.searchParams.get("uren")) || 24));
  const o = guusDagoverzicht(uren);
  const site = (process.env.NEXTAUTH_URL || "https://www.mooihuus.nl").replace(/\/$/, "");
  const vl = await volglijstVandaag().catch(() => null);
  const concepten = getSocialPosts().filter((p) => p.status === "concept").length;
  return NextResponse.json({
    ok: true,
    kort: o.kort,
    instaAkkoord: concepten ? `${concepten} Instagram-post${concepten === 1 ? "" : "s"} wacht${concepten === 1 ? "" : "en"} op je akkoord: ${site}/beheer?tab=social` : "",
    volglijst: vl && vl.items.length
      ? `Instagram-volglijst van vandaag (${vl.items.length} accounts) staat klaar: ${site}/beheer/volglijst`
      : "",
    aantallen: {
      aanvragen: o.aanvragen.length,
      plaatsingen: o.plaatsingen.length,
      tickets: o.tickets.length,
      mislukt: o.mislukt.length,
    },
  });
}
