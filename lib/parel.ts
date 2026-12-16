// ------------------------------------------------------------------
// Wat een parel: de bijzonderste vakantiehuisjes van Nederland.
//
// Kiest uit het aanbod op Mooihuus de huisjes die er écht uitspringen
// (boomhut, tiny house, woonboot, molen, glamping, aan het water, ...).
// Huurhuisjes linken via de bestaande partnerlink (affiliate) door naar de
// verhuurder; te koop staande parels linken naar Mooihuus.
//
// Aan/uit met env PAREL_CHECK:
//   (leeg/"uit") = 404
//   "test"       = alleen met ?k=PAREL_TEST_KEY of als beheerder, noindex (blind)
//   "live"       = openbaar (pas na akkoord van Jasper, daarna domein wateenparel.nl koppelen)
// ------------------------------------------------------------------

import { getListings } from "./db";
import type { Listing } from "./types";

export function parelModus(): "uit" | "test" | "live" {
  const m = (process.env.PAREL_CHECK || "").toLowerCase();
  return m === "live" ? "live" : m === "test" ? "test" : "uit";
}

export interface Soort {
  slug: string;
  naam: string;
  emoji: string;
  zin: string;
  re: RegExp;
}

// Volgorde = voorrang: een huisje komt in de eerste soort die past.
export const SOORTEN: Soort[] = [
  { slug: "boomhut", naam: "Boomhutten", emoji: "🌳", zin: "Slapen tussen de takken", re: /boom ?hut|treehouse|boomhuis|in de bomen/i },
  { slug: "woonboot", naam: "Op het water", emoji: "⛵", zin: "Wakker worden op het water", re: /woonboot|houseboat|drijvend|waterlodge|water ?villa|botel|op het water/i },
  { slug: "molen", naam: "Molens en torens", emoji: "🏰", zin: "Logeren in een monument", re: /\bmolen\b|vuurtoren|\btoren\b|kasteel|stolp|\bkerk\b/i },
  { slug: "tiny", naam: "Tiny houses", emoji: "🛖", zin: "Klein, slim en knus", re: /tiny ?house|tiny ?home|pipowagen|pipo|kabouter|hobbit|cocoon/i },
  { slug: "glamping", naam: "Glamping", emoji: "⛺", zin: "Kamperen met luxe", re: /glamp|safari ?tent|lodge ?tent|yurt|joert|bell ?tent|tipi/i },
  { slug: "wellness", naam: "Met wellness", emoji: "♨️", zin: "Eigen sauna of hottub", re: /sauna|hot ?tub|jacuzzi|bubbelbad|wellness|whirlpool/i },
  { slug: "strand", naam: "Bij het strand", emoji: "🏖️", zin: "Zand tussen je tenen", re: /strand|\bduinen?\b|aan zee|zeezicht|\bkust/i },
  { slug: "water", naam: "Aan het water", emoji: "🌊", zin: "Met je voeten in het water", re: /aan het water|waterfront|eigen steiger|aan het meer|aan de plas|vaarwater/i },
];

export interface Parel {
  listing: Listing;
  soort: Soort;
  url: string;          // waar de knop heen gaat
  extern: boolean;      // true = partner (affiliate), false = Mooihuus-pagina
  knop: string;
  foto?: string;
}

// Alleen titel en type: een omschrijving noemt al snel "dichtbij het strand" of "sauna in het park",
// en dan is het nog geen parel.
function tekst(l: Listing): string {
  return `${l.titel || ""} ${l.type || ""}`;
}
// De echt bijzondere soorten; daaruit komt de parel van de dag.
const TOPSOORTEN = new Set(["boomhut", "woonboot", "molen", "tiny", "glamping"]);

export function soortVan(l: Listing): Soort | null {
  const t = tekst(l);
  return SOORTEN.find((s) => s.re.test(t)) || null;
}

function naarParel(l: Listing, soort: Soort): Parel {
  const extern = !!l.externalUrl && l.doel === "huur";
  return {
    listing: l,
    soort,
    url: extern ? l.externalUrl! : `https://www.mooihuus.nl/aanbod/${encodeURIComponent(l.id)}`,
    extern,
    knop: l.doel === "huur" ? "Bekijk en boek" : "Bekijk op Mooihuus",
    foto: (l.fotos || [])[0],
  };
}

// Alle parels, met foto, live, en met een herkenbare bijzondere soort.
export function alleParels(): Parel[] {
  const uit: Parel[] = [];
  const gezien = new Set<string>();
  for (const l of getListings()) {
    if (l.status !== "live" || l.vervallen) continue;
    if (!(l.fotos || []).length) continue;
    if (l.categorie && l.categorie !== ("recreatie" as any)) continue;
    const s = soortVan(l);
    if (!s) continue;
    // Eén per park+titel, zodat dezelfde huisjes niet tien keer langskomen.
    const sleutel = `${(l.park || "").toLowerCase()}|${(l.titel || "").toLowerCase().slice(0, 40)}`;
    if (gezien.has(sleutel)) continue;
    gezien.add(sleutel);
    uit.push(naarParel(l, s));
  }
  return uit;
}

// Een vaste "parel van de dag": elke dag een andere, voor iedereen dezelfde.
export function parelVanDeDag(parels: Parel[], datum = new Date()): Parel | null {
  if (!parels.length) return null;
  const dag = Math.floor(Date.UTC(datum.getFullYear(), datum.getMonth(), datum.getDate()) / 86400000);
  // Voorkeur voor huurhuisjes (die leveren via de partnerlink iets op).
  const top = parels.filter((p) => p.extern && TOPSOORTEN.has(p.soort.slug));
  const huur = parels.filter((p) => p.extern);
  const pool = top.length >= 7 ? top : huur.length >= 7 ? huur : parels;
  return pool[(dag * 2654435761) % pool.length];
}

// Verspreid over soorten, met de meest bijzondere eerst.
export function perSoort(parels: Parel[], max = 12): { soort: Soort; parels: Parel[] }[] {
  return SOORTEN.map((s) => ({ soort: s, parels: parels.filter((p) => p.soort.slug === s.slug).slice(0, max) }))
    .filter((g) => g.parels.length > 0);
}
