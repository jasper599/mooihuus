import fs from "fs";
import path from "path";
import { getListings } from "./db";
import type { Listing } from "./types";

// ------------------------------------------------------------------
// Eigen prijshistorie: elke dag één momentopname van de huurprijs per nacht
// per park (mediaan van de vanaf-prijzen van onze verhuurpartners op Mooihuus).
// Zo zien we na verloop van tijd prijsverschillen per seizoen en per park.
// Bewaard op het volume, maximaal 2 jaar.
// ------------------------------------------------------------------

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
const FILE = path.join(DATA_DIR, "prijshistorie.json");
const BEWAAR_DAGEN = 730;

type Dag = Record<string, { n: number; mediaan: number }>;
type Historie = Record<string, Dag>; // "YYYY-MM-DD" -> park -> stand

const norm = (s?: string) => (s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
function mediaan(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
function isHuurPerNacht(l: Listing): boolean {
  return l.doel === "huur" && l.status === "live" && l.prijs > 20 && l.prijs < 2000 && /p\.?\s*n|nacht/i.test(l.prijsSuffix || "");
}

function lees(): Historie {
  try { return JSON.parse(fs.readFileSync(FILE, "utf8")) || {}; } catch { return {}; }
}

// Eén keer per dag aanroepen (dagelijkse scheduler). Doet niets als vandaag al is vastgelegd.
export function legPrijzenVast(): void {
  const dag = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Amsterdam" });
  const h = lees();
  if (h[dag]) return;
  const perPark = new Map<string, number[]>();
  for (const l of getListings()) {
    if (!isHuurPerNacht(l)) continue;
    const k = norm(l.park);
    if (!k) continue;
    const a = perPark.get(k) || [];
    a.push(l.prijs);
    perPark.set(k, a);
  }
  const stand: Dag = {};
  perPark.forEach((prijzen, k) => { if (prijzen.length >= 2) stand[k] = { n: prijzen.length, mediaan: Math.round(mediaan(prijzen)) }; });
  h[dag] = stand;
  const grens = new Date(Date.now() - BEWAAR_DAGEN * 86400000).toISOString().slice(0, 10);
  for (const d of Object.keys(h)) if (d < grens) delete h[d];
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(h));
  } catch { /* geen schrijfrechten */ }
}

export interface ParkPrijsverloop {
  vanaf: string;
  dagen: number;
  laagste: { maand: string; mediaan: number };
  hoogste: { maand: string; mediaan: number };
}

// Prijsverloop voor een park, pas zodra er minstens 60 dagen gemeten is.
export function parkPrijsverloop(park?: string): ParkPrijsverloop | null {
  const k = norm(park);
  if (!k) return null;
  const h = lees();
  const dagen = Object.keys(h).filter((d) => h[d]?.[k]).sort();
  if (dagen.length < 60) return null;
  const perMaand = new Map<string, number[]>();
  for (const d of dagen) {
    const m = d.slice(0, 7);
    const a = perMaand.get(m) || [];
    a.push(h[d][k].mediaan);
    perMaand.set(m, a);
  }
  const maanden = Array.from(perMaand.entries()).map(([maand, xs]) => ({ maand, mediaan: Math.round(mediaan(xs)) }));
  if (maanden.length < 2) return null;
  const sorted = [...maanden].sort((a, b) => a.mediaan - b.mediaan);
  return { vanaf: dagen[0], dagen: dagen.length, laagste: sorted[0], hoogste: sorted[sorted.length - 1] };
}
