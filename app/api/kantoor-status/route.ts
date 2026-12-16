import { NextResponse } from "next/server";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { getSocialPosts, getExtraBlogPosts } from "@/lib/db";
import { berekenTvStats, TV_DOELEN } from "@/lib/tvStats";
import { leesFraudeRapport } from "@/lib/fraude";
import { instagramVolgers } from "@/lib/instagramStats";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Status voor het 3D-kantoor van Max (Luyten). Alleen leesrechten, geen persoonsgegevens:
// wanneer elke automatisering voor het laatst draaide plus een paar kerncijfers.
// GET /api/kantoor-status  met header x-kantoor-token (of ?k=) = KANTOOR_STATUS_TOKEN.
// Zonder die variabele (min. 24 tekens) staat dit uit en geeft het 404.

function tokenGeldig(k: string | null): boolean {
  const echt = process.env.KANTOOR_STATUS_TOKEN || "";
  if (!echt || echt.length < 24 || !k) return false;
  const a = crypto.createHash("sha256").update(k).digest();
  const b = crypto.createHash("sha256").update(echt).digest();
  return crypto.timingSafeEqual(a, b);
}

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");

function lees(naam: string): string | null {
  try {
    return fs.readFileSync(path.join(DATA_DIR, naam), "utf8").trim() || null;
  } catch {
    return null;
  }
}

// Stempels staan als ISO-datum, als YYYY-MM-DD of als milliseconden.
function alsIso(v: string | null): string | null {
  if (!v) return null;
  if (/^\d{10,}$/.test(v)) return new Date(Number(v)).toISOString();
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return `${v}T03:00:00.000Z`;
  const t = Date.parse(v);
  return isFinite(t) ? new Date(t).toISOString() : null;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const k = req.headers.get("x-kantoor-token") || url.searchParams.get("k");
  if (!tokenGeldig(k)) return new NextResponse("Not found", { status: 404 });

  const stempels = {
    onderhoud: alsIso(lees("last-onderhoud.txt")), // back-up, verloop, groeimelding, opruimen
    blog: alsIso(lees("last-blog.txt")),
    feeds: alsIso(lees("last-feeds.txt")),
    kolibri: alsIso(lees("last-kolibri.txt")),
    guusMail: alsIso(lees("last-guus-mail.txt")),
    socialGeplandTot: alsIso(lees("social-gepland-tot.txt")),
    fraude: alsIso(lees("last-fraude.txt")),
  };

  let cijfers: Record<string, unknown> = {};
  try {
    const tv = berekenTvStats();
    const ig = await instagramVolgers().catch(() => null);
    const nu = Date.now();
    const posts = getSocialPosts();
    const blogs = getExtraBlogPosts() as any[];
    const laatsteBlog = blogs
      .map((b) => b?.datum || b?.aangemaakt || b?.publishedAt)
      .filter(Boolean)
      .sort()
      .pop() || null;
    cijfers = {
      nieuwWeek: tv.nieuwWeek,
      nieuwVorigeWeek: tv.nieuwVorigeWeek,
      omzetJaar: tv.omzetJaar,
      uniekVandaag: tv.uniekVandaag,
      leadsWeek: tv.dagen.slice(-7).reduce((s, d) => s + (d.leads || 0), 0),
      // Blog- en Huusmeesters-posts staan alleen in Metricool; tel daarom ook de stempel "ingepland tot" mee.
      instaAkkoord: posts.filter((p) => p.status === "concept").length,
      instaGepland: posts.filter((p) => p.status !== "geplaatst" && p.status !== "mislukt" && p.ingeplandVoor && Date.parse(p.ingeplandVoor) > nu).length
        + (Number(lees("social-gepland-tot.txt")) > nu ? 1 : 0),
      instaLaatste: posts.map((p) => p.ingeplandVoor).filter((d): d is string => !!d && Date.parse(d) <= nu).sort().pop() || null,
      laatsteBlog,
      igVolgers: ig?.nu ?? null,
      igVerschil7d: ig?.verschil7d ?? null,
      ...(() => {
        const r = leesFraudeRapport();
        return r ? {
          fraudeVerdacht: r.meldingen.filter((m) => m.niveau === "verdacht").length,
          fraudeLetOp: r.meldingen.filter((m) => m.niveau === "let_op").length,
          fraudeGecontroleerd: r.gecontroleerd,
        } : {};
      })(),
    };
  } catch (e: any) {
    cijfers = { fout: String(e?.message || e).slice(0, 80) };
  }

  return NextResponse.json(
    { ok: true, t: new Date().toISOString(), stempels, cijfers, doelen: TV_DOELEN },
    { headers: { "Cache-Control": "no-store" } },
  );
}
