import { getLiveListings, getPostcodeGeoMap, normaliseerPostcode } from "./db";
import { PROVINCIE_CENTROID, scatter } from "./provincie-geo";
import { findParkCoord } from "./park-geo";
import nl from "./nl-provincies.json";

// ------------------------------------------------------------------
// Kaart van Nederland voor de tv-dashboards (Mooihuus én Max/Luyten).
// Provinciegrenzen: @svg-maps/netherlands (CC BY 4.0, SVG Maps).
// Projectie: Mercator, gekalibreerd op de uiterste punten van NL.
// Geen adressen: alleen een stip per woning (postcode > park > provincie).
// ------------------------------------------------------------------

export const NL_VIEWBOX = { w: 613, h: 724 };
export const NL_PROVINCIES: { naam: string; id: string; path: string }[] = (nl as any).provincies;

const LON0 = 3.358, LON1 = 7.227, LAT0 = 50.75, LAT1 = 53.555;
const merc = (la: number) => Math.log(Math.tan(Math.PI / 4 + (la * Math.PI) / 360));

export function naarKaart(lat: number, lon: number): [number, number] {
  const x = ((lon - LON0) / (LON1 - LON0)) * NL_VIEWBOX.w;
  const y = ((merc(LAT1) - merc(lat)) / (merc(LAT1) - merc(LAT0))) * NL_VIEWBOX.h;
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
}

export interface KaartPunt {
  x: number;
  y: number;
  soort: "recreatie" | "woonhuis";
  bron: string;
}

export function kaartPunten(bron?: string): KaartPunt[] {
  const pcMap = getPostcodeGeoMap();
  const teller: Record<string, number> = {};
  const uit: KaartPunt[] = [];
  for (const l of getLiveListings("alle")) {
    const b = l.source || "eigen";
    if (bron && b !== bron) continue;
    let coord: [number, number] | null = null;
    const pc = l.postcode ? normaliseerPostcode(l.postcode) : "";
    if (pc && pcMap[pc]) coord = pcMap[pc];
    let sleutel = "";
    let spread = 0.15;
    if (!coord) {
      const park = findParkCoord(l.park);
      if (park) { coord = park.coord; sleutel = "park:" + l.park; spread = 0.3; }
    }
    if (!coord && PROVINCIE_CENTROID[l.provincie]) { coord = PROVINCIE_CENTROID[l.provincie]; sleutel = "prov:" + l.provincie; spread = 1; }
    if (!coord) continue;
    if (sleutel) {
      const i = (teller[sleutel] = (teller[sleutel] || 0) + 1);
      coord = scatter(coord, i, spread);
    }
    const [x, y] = naarKaart(coord[0], coord[1]);
    if (x < 0 || y < 0 || x > NL_VIEWBOX.w || y > NL_VIEWBOX.h) continue;
    uit.push({ x, y, soort: l.categorie === "woonhuis" ? "woonhuis" : "recreatie", bron: b });
  }
  return uit;
}
