import { getListings } from "./db";
import type { Listing } from "./types";

// ------------------------------------------------------------------
// Marktcijfers uit het eigen Mooihuus-aanbod (koop), per park of provincie:
// aantal te koop, vraagprijs per m², hoe lang woningen online staan en
// hoeveel er als verkocht gemarkeerd zijn.
// ------------------------------------------------------------------

const norm = (s?: string) => (s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
function mediaan(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return 0;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
const isKoop = (l: Listing) => l.doel === "koop" && l.prijs >= 15000 && l.prijs < 5_000_000 && (!l.categorie || l.categorie === ("recreatie" as any));

export interface Marktdata {
  niveau: string;       // "op <park>" of "in <provincie>"
  teKoop: number;
  verkocht: number;
  prijsPerM2: number | null;
  m2Aantal: number;
  dagenOnline: number | null;
}

export function marktdata(park?: string, provincie?: string): Marktdata | null {
  const alle = getListings().filter(isKoop);
  const pk = norm(park), pv = norm(provincie);
  let set: Listing[] = [];
  let niveau = "";
  if (pk) { set = alle.filter((l) => norm(l.park) === pk); niveau = `op ${park}`; }
  if (set.length < 3 && pv) { set = alle.filter((l) => norm(l.provincie) === pv); niveau = `in ${provincie}`; }
  if (set.length < 3) return null;
  const live = set.filter((l) => l.status === "live");
  const verkocht = set.filter((l) => l.status === "verkocht").length;
  const m2 = live.filter((l) => l.m2 >= 15 && l.m2 < 1000).map((l) => l.prijs / l.m2);
  const nu = Date.now();
  const dagen = live.map((l) => (nu - Date.parse(l.aangemaakt)) / 86400000).filter((d) => d >= 0 && d < 3650);
  return {
    niveau,
    teKoop: live.length,
    verkocht,
    prijsPerM2: m2.length >= 3 ? Math.round(mediaan(m2)) : null,
    m2Aantal: m2.length,
    dagenOnline: dagen.length >= 3 ? Math.round(mediaan(dagen)) : null,
  };
}
