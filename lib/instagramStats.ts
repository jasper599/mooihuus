import fs from "fs";
import path from "path";
import { instagramEnabled } from "./instagram";

// ------------------------------------------------------------------
// Instagram-volgers voor het tv-dashboard.
// - Huidig aantal via de Graph API (veld followers_count), 5 min gecachet.
// - Historie: één meetpunt per uur in $DATA_DIR/instagram-volgers.json
//   (rollend, max. 90 dagen). Zo groeit de grafiek vanzelf op.
// Werkt met de bestaande IG_ACCESS_TOKEN / IG_BUSINESS_ID.
// ------------------------------------------------------------------

const GRAPH = "https://graph.facebook.com/v21.0";
const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
const FILE = path.join(DATA_DIR, "instagram-volgers.json");
const UUR = 60 * 60 * 1000;
const BEWAAR = 90 * 24 * UUR;

type Meetpunt = { t: string; n: number };
type Cache = { n: number | null; opgehaald: number; fout?: string };
const cache: Cache = ((globalThis as any).__mhIgVolgers ??= { n: null, opgehaald: 0 });

function leesHistorie(): Meetpunt[] {
  try {
    const x = JSON.parse(fs.readFileSync(FILE, "utf8"));
    return Array.isArray(x) ? x : [];
  } catch {
    return [];
  }
}

function bewaarMeetpunt(n: number) {
  const h = leesHistorie();
  const laatste = h.length ? Date.parse(h[h.length - 1].t) : 0;
  if (Date.now() - laatste < UUR) return;
  h.push({ t: new Date().toISOString(), n });
  const grens = Date.now() - BEWAAR;
  const kort = h.filter((m) => Date.parse(m.t) >= grens);
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(kort));
  } catch {
    // Geen schrijfrechten: dan alleen het live getal, geen historie.
  }
}

export interface InstagramVolgers {
  actief: boolean;
  nu: number | null;
  fout?: string;
  // Laatste 30 dagen, één punt per dag (laatste meting van die dag).
  dagen: { datum: string; n: number }[];
  verschil7d: number | null;
}

// Alleen-lezen token voor volgers (Instagram-login, begint met "IG"), los van het plaatsen.
// IG_STATS_TOKEN wordt NIET gebruikt om te posten: plaatsen blijft via Metricool lopen.
// Het token (60 dagen geldig) wordt automatisch ververst en op het volume bewaard.
const TOKEN_FILE = path.join(DATA_DIR, "ig-stats-token.json");
export function statsToken(): string {
  try {
    const t = JSON.parse(fs.readFileSync(TOKEN_FILE, "utf8"));
    if (t?.token && t?.bron === (process.env.IG_STATS_TOKEN || "").slice(0, 12)) return String(t.token);
  } catch { /* geen bewaard token */ }
  return process.env.IG_STATS_TOKEN || process.env.IG_ACCESS_TOKEN || "";
}
function statsActief(): boolean {
  return !!(statsToken() && process.env.IG_BUSINESS_ID) || instagramEnabled();
}
async function ververs(token: string): Promise<void> {
  if (!token.startsWith("IG")) return;
  try {
    const st = fs.existsSync(TOKEN_FILE) ? JSON.parse(fs.readFileSync(TOKEN_FILE, "utf8")) : {};
    if (st?.t && Date.now() - Date.parse(st.t) < 20 * 24 * UUR) return; // elke ~20 dagen
    const r = await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`, { cache: "no-store" });
    const d: any = await r.json().catch(() => ({}));
    if (r.ok && d?.access_token) {
      fs.writeFileSync(TOKEN_FILE, JSON.stringify({ token: d.access_token, t: new Date().toISOString(), bron: (process.env.IG_STATS_TOKEN || "").slice(0, 12) }));
    }
  } catch { /* volgende keer opnieuw */ }
}

export async function instagramVolgers(): Promise<InstagramVolgers> {
  if (!statsActief()) return { actief: false, nu: null, dagen: [], verschil7d: null };

  if (Date.now() - cache.opgehaald > 5 * 60 * 1000) {
    try {
      const c = new AbortController();
      const to = setTimeout(() => c.abort(), 8000);
      const tok = statsToken();
      const basis = tok.startsWith("IG") ? "https://graph.instagram.com/v21.0" : GRAPH;
      const r = await fetch(
        `${basis}/${process.env.IG_BUSINESS_ID}?fields=followers_count&access_token=${encodeURIComponent(tok)}`,
        { signal: c.signal, cache: "no-store" },
      );
      void ververs(tok);
      clearTimeout(to);
      const d: any = await r.json().catch(() => ({}));
      if (r.ok && typeof d?.followers_count === "number") {
        cache.n = d.followers_count;
        cache.fout = undefined;
        bewaarMeetpunt(d.followers_count);
      } else {
        cache.fout = d?.error?.message || `status ${r.status}`;
      }
    } catch (e: any) {
      cache.fout = e?.name === "AbortError" ? "time-out" : "verbindingsfout";
    }
    cache.opgehaald = Date.now();
  }

  const perDag = new Map<string, number>();
  for (const m of leesHistorie()) perDag.set(m.t.slice(0, 10), m.n);
  const dagen = Array.from(perDag.entries())
    .map(([datum, n]) => ({ datum, n }))
    .slice(-30);
  const weekTerug = dagen.length >= 8 ? dagen[dagen.length - 8].n : null;

  return {
    actief: true,
    nu: cache.n,
    fout: cache.fout,
    dagen,
    verschil7d: cache.n !== null && weekTerug !== null ? cache.n - weekTerug : null,
  };
}
