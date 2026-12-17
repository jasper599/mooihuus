import { NextResponse } from "next/server";
import crypto from "crypto";
import { getSocialPosts, getSocialPost, updateSocialPost, getListing } from "@/lib/db";
import { herschrijfCaption, onthoudStijlRegel, zonderStreepjes } from "@/lib/social-stijl";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Instagram-concepten van Mooihuus goedkeuren via Max (WhatsApp) in plaats van in beheer.
// Toegang alleen met header x-kantoor-token = KANTOOR_STATUS_TOKEN (dezelfde sleutel als /api/kantoor-status).
//   GET  -> openstaande concepten (id, soort, onderwerp, caption, foto)
//   POST {id, actie: "goedkeuren" | "opmerking" | "annuleren", opmerking?, onthoud?}
// Na goedkeuren plaatst de bestaande scheduler de post op het geplande moment, net als vanuit beheer.
function tokenGeldig(k: string | null): boolean {
  const echt = process.env.KANTOOR_STATUS_TOKEN || "";
  if (!echt || echt.length < 24 || !k) return false;
  const a = crypto.createHash("sha256").update(k).digest();
  const b = crypto.createHash("sha256").update(echt).digest();
  return crypto.timingSafeEqual(a, b);
}

const site = () => (process.env.NEXTAUTH_URL || "https://www.mooihuus.nl").replace(/\/$/, "");
const abs = (u?: string) => (!u ? null : u.startsWith("/") ? site() + u : u);

export async function GET(req: Request) {
  if (!tokenGeldig(req.headers.get("x-kantoor-token"))) return new NextResponse("Not found", { status: 404 });
  const concepten = getSocialPosts()
    .filter((p) => p.status === "concept")
    .map((p) => {
      const l = p.listingId ? getListing(p.listingId) : undefined;
      return {
        id: p.id,
        soort: p.soort || "woning",
        onderwerp: p.onderwerp || l?.titel || "",
        tekst: p.tekst || "",
        fotoUrl: abs(p.fotoUrl || l?.fotos?.[0]),
        ingeplandVoor: p.ingeplandVoor || null,
        aangemaakt: p.aangemaakt,
      };
    });
  return NextResponse.json({ concepten }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  if (!tokenGeldig(req.headers.get("x-kantoor-token"))) return new NextResponse("Not found", { status: 404 });
  const b = await req.json().catch(() => ({}));
  const post = getSocialPost(String(b.id || ""));
  if (!post) return NextResponse.json({ error: "Post niet gevonden." }, { status: 404 });
  const actie = String(b.actie || "");

  if (actie === "goedkeuren") {
    if (post.status !== "concept") return NextResponse.json({ error: "Alleen een concept kan worden goedgekeurd." }, { status: 400 });
    const p = updateSocialPost(post.id, { status: "goedgekeurd", notitie: undefined });
    return NextResponse.json({ ok: true, status: p?.status });
  }
  if (actie === "opmerking") {
    const opm = String(b.opmerking || "").trim().slice(0, 500);
    if (!opm) return NextResponse.json({ error: "Lege opmerking." }, { status: 400 });
    if (b.onthoud) onthoudStijlRegel(opm);
    const tekst = await herschrijfCaption(post.tekst || "", opm);
    const p = updateSocialPost(post.id, { tekst: zonderStreepjes(tekst) });
    return NextResponse.json({ ok: true, tekst: p?.tekst });
  }
  if (actie === "annuleren") {
    if (post.status !== "concept") return NextResponse.json({ error: "Alleen een concept kan worden geschrapt." }, { status: 400 });
    const p = updateSocialPost(post.id, { status: "mislukt", notitie: "Afgewezen via Max (WhatsApp)" });
    return NextResponse.json({ ok: true, status: p?.status });
  }
  return NextResponse.json({ error: "Onbekende actie." }, { status: 400 });
}
