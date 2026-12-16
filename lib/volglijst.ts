import fs from "fs";
import path from "path";
import { getListings } from "./db";
import { statsToken } from "./instagramStats";

// ------------------------------------------------------------------
// Dagelijkse Instagram-volglijst voor @mooi.huus.
// Guus volgt NIET zelf (dat mag niet volgens Instagram en kost het account).
// Hij zet elke dag ~40 relevante accounts klaar; Jasper tikt ze zelf aan.
// Bronnen, in volgorde:
//  1. Mensen die op posts van @mooi.huus reageerden (exacte gebruikersnaam).
//  2. Parken uit het eigen aanbod (meeste woningen eerst), als zoekopdracht
//     in Instagram, omdat de API geen accounts op naam kan opzoeken.
// Wat gevolgd of overgeslagen is, komt nooit meer terug.
// ------------------------------------------------------------------

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
const FILE = path.join(DATA_DIR, "volglijst.json");
export const VOLG_PER_DAG = Math.max(5, Math.min(60, Number(process.env.VOLGLIJST_PER_DAG) || 40));

export type VolgStatus = "gevolgd" | "overslaan" | "getoond";
export type VolgItem = { key: string; soort: "reageerder" | "park"; label: string; url: string; reden: string };
type State = { dag: string; vandaag: VolgItem[]; klaar: Record<string, VolgStatus> };

function vandaagNL(): string {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Amsterdam" });
}
function lees(): State {
  try {
    const s = JSON.parse(fs.readFileSync(FILE, "utf8"));
    if (s && typeof s === "object") return { dag: s.dag || "", vandaag: s.vandaag || [], klaar: s.klaar || {} };
  } catch { /* nog niets */ }
  return { dag: "", vandaag: [], klaar: {} };
}
function schrijf(s: State) {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(s));
  } catch { /* geen schrijfrechten */ }
}

const ONBRUIKBAAR = /^(-|n\.?v\.?t\.?|geen|onbekend|vrijstaand|particulier|nee|ja|\s*)$/i;

function parkItems(): VolgItem[] {
  const tel = new Map<string, { naam: string; n: number }>();
  for (const l of getListings()) {
    if (l.status !== "live") continue;
    const naam = (l.park || "").trim().replace(/\s+/g, " ");
    if (naam.length < 4 || ONBRUIKBAAR.test(naam)) continue;
    const key = "park:" + naam.toLowerCase();
    const t = tel.get(key);
    if (t) t.n++; else tel.set(key, { naam, n: 1 });
  }
  return Array.from(tel.entries())
    .sort((a, b) => b[1].n - a[1].n)
    .map(([key, { naam, n }]) => ({
      key,
      soort: "park" as const,
      label: naam,
      url: `https://www.instagram.com/explore/search/keyword/?q=${encodeURIComponent(naam)}`,
      reden: `Park uit ons aanbod (${n} ${n === 1 ? "woning" : "woningen"}), zoek en volg het park`,
    }));
}

async function reageerderItems(): Promise<VolgItem[]> {
  const tok = statsToken();
  if (!tok.startsWith("IG")) return [];
  try {
    const c = new AbortController();
    const to = setTimeout(() => c.abort(), 8000);
    const r = await fetch(
      `https://graph.instagram.com/v21.0/me/media?fields=comments.limit(50){username}&limit=25&access_token=${encodeURIComponent(tok)}`,
      { signal: c.signal, cache: "no-store" },
    );
    clearTimeout(to);
    const d: any = await r.json().catch(() => ({}));
    if (!r.ok || !Array.isArray(d?.data)) return [];
    const namen = new Set<string>();
    for (const m of d.data) for (const cm of m?.comments?.data || []) {
      const u = String(cm?.username || "").trim();
      if (u && u !== "mooi.huus") namen.add(u);
    }
    return Array.from(namen).map((u) => ({
      key: "ig:" + u.toLowerCase(),
      soort: "reageerder" as const,
      label: "@" + u,
      url: `https://www.instagram.com/${encodeURIComponent(u)}/`,
      reden: "Reageerde op een post van @mooi.huus",
    }));
  } catch {
    return [];
  }
}

// De lijst van vandaag. Wordt één keer per dag samengesteld en blijft die dag gelijk.
export async function volglijstVandaag(): Promise<{ dag: string; items: (VolgItem & { status?: VolgStatus })[]; overInPool: number }> {
  const s = lees();
  const dag = vandaagNL();
  const pool = [...(await reageerderItems()), ...parkItems()];
  if (s.dag !== dag) {
    for (const it of s.vandaag) if (!s.klaar[it.key]) s.klaar[it.key] = "getoond";
    let kies = pool.filter((p) => !s.klaar[p.key]);
    if (kies.length < VOLG_PER_DAG) {
      // Pool bijna op: eerder getoonde (niet gevolgde, niet overgeslagen) komen terug.
      kies = kies.concat(pool.filter((p) => s.klaar[p.key] === "getoond"));
      for (const p of kies) if (s.klaar[p.key] === "getoond") delete s.klaar[p.key];
    }
    s.dag = dag;
    s.vandaag = kies.slice(0, VOLG_PER_DAG);
    schrijf(s);
  }
  const overInPool = pool.filter((p) => !s.klaar[p.key] && !s.vandaag.some((v) => v.key === p.key)).length;
  return { dag, items: s.vandaag.map((it) => ({ ...it, status: s.klaar[it.key] })), overInPool };
}

export function zetVolgStatus(key: string, status: "gevolgd" | "overslaan" | "open"): boolean {
  const s = lees();
  if (!s.vandaag.some((v) => v.key === key)) return false;
  if (status === "open") delete s.klaar[key];
  else s.klaar[key] = status;
  schrijf(s);
  return true;
}

export function volglijstTelling(): { gevolgdTotaal: number } {
  const s = lees();
  return { gevolgdTotaal: Object.values(s.klaar).filter((v) => v === "gevolgd").length };
}
