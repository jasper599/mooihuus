// ------------------------------------------------------------------
// Rendementscheck (Mooihuus, Huus B.V.)
//
// Rekent een INDICATIE uit van wat een vakantiewoning bij verhuur kan
// opleveren. Elke waarde in het rapport heeft een herkomst ("bron"), zodat
// de lezer precies ziet wat uit data komt, wat de gebruiker zelf invulde
// en wat een aanname van ons is.
//
// Geen taxatie, geen financieel of fiscaal advies.
//
// Aan/uit met env RENDEMENT_CHECK:
//   (leeg/"uit") = pagina geeft 404
//   "test"       = alleen bereikbaar met ?k=RENDEMENT_TEST_KEY of als beheerder (blind)
//   "live"       = openbaar (pas na akkoord van Jasper)
// ------------------------------------------------------------------

import { getListings } from "./db";
import type { Listing } from "./types";

export type Bron = "data" | "invoer" | "aanname";

export interface Regel {
  label: string;
  waarde: string;
  bron: Bron;
  uitleg: string;
}

export interface Scenario {
  naam: "Voorzichtig" | "Gemiddeld" | "Gunstig";
  nachtprijs: number;
  nachten: number;
  bruto: number;
  commissie: number;
  vasteLasten: number;
  onderhoud: number;
  netto: number;
  brutoPct: number | null;
  nettoPct: number | null;
}

export interface Invoer {
  park?: string;
  provincie?: string;
  personen?: number;
  aankoopprijs?: number;
  eigenOpbrengst?: number;
  vasteLasten?: number;
  eigenWeken?: number;
  verhuur?: "organisatie" | "zelf";
  cbs?: import("./cbs").CbsBezetting | null;
  prijsverloop?: import("./prijshistorie").ParkPrijsverloop | null;
  markt?: import("./marktdata").Marktdata | null; // officiële bezetting bungalowparken (CBS), door de pagina opgehaald
}

export interface Rapport {
  ok: boolean;
  seizoen?: { maand: number; aandeel: number }[];
  fout?: string;
  invoer: Invoer;
  niveauPrijs: string;      // waar de huurprijzen vandaan komen (park / provincie / Nederland)
  aantalHuur: number;       // aantal huuradvertenties waarop het rekent
  niveauWaarde: string | null;
  aantalKoop: number;
  waarde: number | null;
  waardeBron: Bron | null;
  scenarios: Scenario[];
  regels: Regel[];
  datum: string;
}

// ---------- Aannames (in één plek, zodat ze in het rapport en de uitleg gelijk zijn) ----------
function getal(env: string, standaard: number): number {
  const v = Number(process.env[env]);
  return Number.isFinite(v) && v > 0 ? v : standaard;
}
export const AANNAMES = {
  nachtenLaag: getal("RENDEMENT_NACHTEN_LAAG", 100),
  nachtenMidden: getal("RENDEMENT_NACHTEN_MIDDEN", 140),
  nachtenHoog: getal("RENDEMENT_NACHTEN_HOOG", 180),
  commissieOrganisatie: getal("RENDEMENT_COMMISSIE_ORG", 0.25),
  commissieZelf: getal("RENDEMENT_COMMISSIE_ZELF", 0.08),
  vasteLastenStandaard: getal("RENDEMENT_VASTE_LASTEN", 3000),
  onderhoudPct: getal("RENDEMENT_ONDERHOUD_PCT", 0.01),
};

export function rendementModus(): "uit" | "test" | "live" {
  const m = (process.env.RENDEMENT_CHECK || "").toLowerCase();
  return m === "live" ? "live" : m === "test" ? "test" : "uit";
}

const norm = (s?: string) => (s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function kwantiel(xs: number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return 0;
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

const euro0 = (n: number) => "€ " + Math.round(n).toLocaleString("nl-NL");
const pct = (n: number | null) => (n == null ? "n.v.t." : (n * 100).toLocaleString("nl-NL", { maximumFractionDigits: 1 }) + "%");

function isHuurPerNacht(l: Listing): boolean {
  return l.doel === "huur" && l.status === "live" && l.prijs > 20 && l.prijs < 2000 && /p\.?\s*n|nacht/i.test(l.prijsSuffix || "");
}
function isKoop(l: Listing): boolean {
  return l.doel === "koop" && (l.status === "live" || l.status === "verkocht") && l.prijs >= 15000 && l.prijs < 5_000_000
    && (!l.categorie || l.categorie === ("recreatie" as any));
}

// Lijst met parken en provincies voor de keuzelijsten.
export function keuzes(): { parken: string[]; provincies: string[] } {
  const alle = getListings();
  const parken = new Set<string>();
  const provs = new Set<string>();
  for (const l of alle) {
    if (!(isHuurPerNacht(l) || isKoop(l))) continue;
    if (l.park && l.park.length < 80) parken.add(l.park.trim());
    if (l.provincie && l.provincie !== "Nederland") provs.add(l.provincie.trim());
  }
  return { parken: Array.from(parken).sort((a, b) => a.localeCompare(b, "nl")), provincies: Array.from(provs).sort((a, b) => a.localeCompare(b, "nl")) };
}

export function berekenRendement(inv: Invoer): Rapport {
  const alle = getListings();
  const huur = alle.filter(isHuurPerNacht);
  const koop = alle.filter(isKoop);
  const personen = inv.personen && inv.personen > 0 ? Math.min(30, inv.personen) : undefined;
  const pk = norm(inv.park);
  const prov = norm(inv.provincie);
  const pastPers = (l: Listing, marge: number) => !personen || Math.abs((l.personen || 0) - personen) <= marge;

  // 1) Huurprijzen: park -> provincie -> Nederland, steeds met vergelijkbaar aantal personen.
  let niveauPrijs = "";
  let set: Listing[] = [];
  const zelfdePark = pk ? huur.filter((l) => norm(l.park) === pk && pastPers(l, 1)) : [];
  const zelfdeProv = prov ? huur.filter((l) => norm(l.provincie) === prov && pastPers(l, 1)) : [];
  if (zelfdePark.length >= 3) { set = zelfdePark; niveauPrijs = `vergelijkbare huurwoningen op ${inv.park}`; }
  else if (zelfdeProv.length >= 5) { set = zelfdeProv; niveauPrijs = `vergelijkbare huurwoningen in ${inv.provincie}`; }
  else { set = huur.filter((l) => pastPers(l, 1)); niveauPrijs = "vergelijkbare huurwoningen in heel Nederland"; }

  const datum = new Date().toISOString();
  const leeg: Rapport = { ok: false, invoer: inv, niveauPrijs, aantalHuur: set.length, niveauWaarde: null, aantalKoop: 0, waarde: null, waardeBron: null, scenarios: [], regels: [], datum };
  if (set.length < 5) return { ...leeg, fout: "Er zijn te weinig vergelijkbare huurwoningen om een betrouwbare indicatie te geven." };

  const prijzen = set.map((l) => l.prijs);
  const p25 = kwantiel(prijzen, 0.25), p50 = kwantiel(prijzen, 0.5), p75 = kwantiel(prijzen, 0.75);

  // 2) Waarde: opgegeven aankoopprijs, anders mediaan van vergelijkbare vraagprijzen.
  let waarde: number | null = null, waardeBron: Bron | null = null, niveauWaarde: string | null = null, aantalKoop = 0;
  if (inv.aankoopprijs && inv.aankoopprijs >= 15000) {
    waarde = inv.aankoopprijs; waardeBron = "invoer"; niveauWaarde = "door jou ingevuld";
  } else {
    const kPark = pk ? koop.filter((l) => norm(l.park) === pk && pastPers(l, 2)) : [];
    const kProv = prov ? koop.filter((l) => norm(l.provincie) === prov && pastPers(l, 1)) : [];
    let ks: Listing[] = [];
    if (kPark.length >= 2) { ks = kPark; niveauWaarde = `vraagprijzen op ${inv.park}`; }
    else if (kProv.length >= 5) { ks = kProv; niveauWaarde = `vraagprijzen in ${inv.provincie}`; }
    if (ks.length) { waarde = kwantiel(ks.map((l) => l.prijs), 0.5); waardeBron = "data"; aantalKoop = ks.length; }
  }

  // 3) Kosten.
  const eigenNachten = Math.max(0, Math.min(52, inv.eigenWeken || 0)) * 7;
  const commissiePct = inv.verhuur === "zelf" ? AANNAMES.commissieZelf : AANNAMES.commissieOrganisatie;
  const vaste = inv.vasteLasten && inv.vasteLasten > 0 ? inv.vasteLasten : AANNAMES.vasteLastenStandaard;
  const vasteBron: Bron = inv.vasteLasten && inv.vasteLasten > 0 ? "invoer" : "aanname";
  const onderhoud = waarde ? waarde * AANNAMES.onderhoudPct : 0;

  // Voorzichtig scenario uit CBS-data als die er is, anders de aanname.
  const cbs = inv.cbs || null;
  const nLaag = cbs ? cbs.nachtenEquivalent : AANNAMES.nachtenLaag;
  const nMidden = Math.max(AANNAMES.nachtenMidden, nLaag + 20);
  const nHoog = Math.max(AANNAMES.nachtenHoog, nMidden + 30);
  const maak = (naam: Scenario["naam"], nachtprijs: number, nachtenBasis: number): Scenario => {
    const nachten = Math.max(0, Math.min(365 - eigenNachten, nachtenBasis - Math.round(eigenNachten * 0.5)));
    const bruto = nachtprijs * nachten;
    const commissie = bruto * commissiePct;
    const netto = bruto - commissie - vaste - onderhoud;
    return { naam, nachtprijs, nachten, bruto, commissie, vasteLasten: vaste, onderhoud, netto,
      brutoPct: waarde ? bruto / waarde : null, nettoPct: waarde ? netto / waarde : null };
  };
  const scenarios = [
    maak("Voorzichtig", p25, nLaag),
    maak("Gemiddeld", p50, nMidden),
    maak("Gunstig", p75, nHoog),
  ];

  const regels: Regel[] = [
    { label: "Prijs per nacht", waarde: `${euro0(p25)} / ${euro0(p50)} / ${euro0(p75)}`, bron: "data",
      uitleg: `Laag, midden en hoog (25e, 50e en 75e percentiel) van de vanaf-prijzen per nacht van ${set.length} ${niveauPrijs}, voor ${personen ? `${personen} personen (plus of min 1)` : "alle groottes"}, zoals die op ${datum.slice(0, 10)} op Mooihuus.nl stonden via onze verhuurpartners. Dit zijn vraagprijzen van verhuurders, vaak voor het laagseizoen. Werkelijke opbrengsten per nacht kunnen hoger of lager liggen.` },
    ...(cbs ? [{ label: "Bezetting bungalowparken (CBS)", waarde: `${pct(cbs.bezettingPct)} ≈ ${cbs.nachtenEquivalent} nachten`, bron: "data" as Bron,
      uitleg: `Officiële cijfers van het CBS over ${cbs.jaar}${cbs.voorlopig ? " (voorlopig)" : ""}: op huisjesterreinen in ${cbs.regio} waren ${Math.round(cbs.overnachtingen * 1000).toLocaleString("nl-NL")} overnachtingen op ${Math.round(cbs.slaapplaatsen).toLocaleString("nl-NL")} slaapplaatsen. Dat is een gemiddelde bezetting van ${pct(cbs.bezettingPct)} van alle slaapplaatsen, omgerekend ${cbs.nachtenEquivalent} nachten per jaar. Dit is de bezetting per bed, niet per huisje: een huisje dat verhuurd is maar niet vol zit, telt maar deels mee. De bezetting van een huisje zelf ligt daardoor meestal hoger. Daarom gebruiken we dit getal als voorzichtig scenario. Bron: CBS StatLine, tabellen 82059NED en 82062NED (CC BY 4.0).` }] : []),
    { label: "Verhuurde nachten per jaar", waarde: `${scenarios[0].nachten} / ${scenarios[1].nachten} / ${scenarios[2].nachten}`, bron: "aanname" as Bron,
      uitleg: `${cbs ? `Voorzichtig: ${nLaag} nachten, afgeleid van de CBS-bezetting hierboven. Gemiddeld en gunstig: aannames van Mooihuus van ${nMidden} en ${nHoog} nachten` : `Aanname van Mooihuus: ${AANNAMES.nachtenLaag}, ${AANNAMES.nachtenMidden} en ${AANNAMES.nachtenHoog} verhuurde nachten per jaar als voorzichtig, gemiddeld en gunstig scenario`}${eigenNachten ? `, verminderd met de helft van jouw ${eigenNachten} nachten eigen gebruik (eigen gebruik valt vaak deels in rustige periodes)` : ""}. Dit is geen meting van deze woning of dit park. De bezetting hangt sterk af van ligging, seizoen, kwaliteit, prijs en verhuurorganisatie.` },
    { label: "Kosten verhuur", waarde: `${Math.round(commissiePct * 100)}% van de huuropbrengst`, bron: "aanname",
      uitleg: inv.verhuur === "zelf"
        ? `Aanname voor zelf verhuren via een boekingsplatform: ${Math.round(AANNAMES.commissieZelf * 100)}% voor platform- en betaalkosten. Je eigen tijd en marketing rekenen we niet mee.`
        : `Aanname voor verhuur via een verhuurorganisatie of park: ${Math.round(AANNAMES.commissieOrganisatie * 100)}% van de huuropbrengst. Percentages verschillen per organisatie en contract; vraag het na bij jouw park.` },
    { label: "Vaste lasten per jaar", waarde: euro0(vaste), bron: vasteBron,
      uitleg: vasteBron === "invoer"
        ? "Door jou ingevuld (bijvoorbeeld erfpacht, parkbijdrage, servicekosten, verzekering, gemeentelijke belastingen en energie)."
        : `Je vulde geen vaste lasten in. We rekenen met een aanname van ${euro0(AANNAMES.vasteLastenStandaard)} per jaar voor parkbijdrage, servicekosten, verzekering, gemeentelijke belastingen en energie. Erfpacht kan daar flink bovenop komen. Vul je eigen bedrag in voor een scherpere uitkomst.` },
    { label: "Onderhoud per jaar", waarde: waarde ? euro0(onderhoud) : "niet berekend", bron: "aanname",
      uitleg: waarde ? `Aanname: ${(AANNAMES.onderhoudPct * 100).toLocaleString("nl-NL")}% van de waarde per jaar als reservering voor onderhoud en vervanging.` : "Zonder waarde rekenen we geen onderhoud mee." },
    { label: "Waarde", waarde: waarde ? euro0(waarde) : "onbekend", bron: waardeBron || "aanname",
      uitleg: waardeBron === "invoer"
        ? "De aankoopprijs die je zelf invulde."
        : waarde
          ? `Mediaan van de vraagprijzen van ${aantalKoop} vergelijkbare recreatiewoningen (${niveauWaarde}) op Mooihuus.nl. Vraagprijzen zijn geen verkoopprijzen en geen taxatie.`
          : "We vonden te weinig vergelijkbare vraagprijzen. Vul een aankoopprijs in om ook het rendement in procenten te zien." },
  ];
  if (inv.eigenOpbrengst && inv.eigenOpbrengst > 0) {
    regels.push({ label: "Jouw eigen opgave", waarde: euro0(inv.eigenOpbrengst) + " per jaar", bron: "invoer",
      uitleg: "De huuropbrengst die je zelf opgaf. Die zetten we naast de scenario's ter vergelijking; we rekenen er niet mee." });
  }

  // Extra CBS-context: verblijfsduur, herkomst, groei van vraag en aanbod.
  const c = inv.cbs;
  if (c?.verblijfsduur) regels.push({ label: "Gemiddelde verblijfsduur", waarde: `${c.verblijfsduur.toLocaleString("nl-NL")} nachten`, bron: "data",
    uitleg: `Gasten op bungalowparken in ${c.regio} bleven in ${c.jaar} gemiddeld ${c.verblijfsduur.toLocaleString("nl-NL")} nachten (overnachtingen gedeeld door gasten, CBS). Korte verblijven betekenen vaker schoonmaken en wisselen; reken daarmee bij je kosten.` });
  if (c?.aandeelBuitenland != null) regels.push({ label: "Gasten uit het buitenland", waarde: pct(c.aandeelBuitenland), bron: "data",
    uitleg: `${pct(c.aandeelBuitenland)} van de overnachtingen op bungalowparken in ${c.regio} kwam in ${c.jaar} van buitenlandse gasten${c.topLanden?.length ? `, vooral uit ${c.topLanden.map((l) => `${l.land} (${pct(l.aandeel)})`).join(", ")}` : ""} (CBS). Handig om te weten voor je advertentie en de talen waarin je verhuurt.` });
  if (c?.groeiNachten != null || c?.groeiBedden != null) {
    const g = (n?: number) => (n == null ? "onbekend" : `${n >= 0 ? "+" : ""}${(n * 100).toLocaleString("nl-NL", { maximumFractionDigits: 1 })}%`);
    regels.push({ label: "Vraag en aanbod in de regio", waarde: `vraag ${g(c.groeiNachten)} · aanbod ${g(c.groeiBedden)}`, bron: "data",
      uitleg: `Verandering in ${c.jaar} ten opzichte van het jaar ervoor in ${c.regio}, volgens het CBS: overnachtingen op bungalowparken ${g(c.groeiNachten)} en het aantal slaapplaatsen ${g(c.groeiBedden)}. Groeit de vraag harder dan het aanbod, dan is dat gunstig voor de bezetting; andersom wordt het drukker met concurrentie.` });
  }
  // Eigen marktcijfers uit het koopaanbod.
  const mk = inv.markt;
  if (mk) {
    const delen = [`${mk.teKoop} te koop`, mk.verkocht ? `${mk.verkocht} verkocht` : "", mk.prijsPerM2 ? `${euro0(mk.prijsPerM2)} per m²` : ""].filter(Boolean);
    regels.push({ label: `Koopmarkt ${mk.niveau}`, waarde: delen.join(" · "), bron: "data",
      uitleg: `Uit het aanbod op Mooihuus ${mk.niveau}: ${mk.teKoop} recreatiewoningen te koop${mk.verkocht ? ` en ${mk.verkocht} als verkocht gemarkeerd` : ""}.${mk.prijsPerM2 ? ` De mediaan van de vraagprijs per m² is ${euro0(mk.prijsPerM2)} (op basis van ${mk.m2Aantal} woningen met een opgegeven oppervlakte).` : ""}${mk.dagenOnline != null ? ` Woningen die nu te koop staan, staan gemiddeld (mediaan) ${mk.dagenOnline} dagen online. Dat zegt iets over hoe snel je er later weer vanaf komt.` : ""} Vraagprijzen zijn geen verkoopprijzen.` });
  }
  // Toeristenbelasting: geen open bestand met tarieven per gemeente, dus uitleg in plaats van een verzonnen getal.
  regels.push({ label: "Toeristenbelasting", waarde: "betaalt de gast", bron: "aanname",
    uitleg: "Toeristenbelasting is een bedrag per persoon per nacht dat de gemeente heft. Meestal betaalt de gast het bovenop de huurprijs en draagt de verhuurorganisatie of jij het af, dus we rekenen het niet als kosten. Het tarief verschilt sterk per gemeente; vraag het na bij de gemeente of het park." });
  // Eigen prijshistorie per park, zodra er genoeg dagen gemeten zijn.
  const pv = inv.prijsverloop;
  if (pv) {
    const mnd = (m: string) => new Date(m + "-01").toLocaleDateString("nl-NL", { month: "long", year: "numeric" });
    regels.push({ label: "Prijsverloop op dit park", waarde: `${euro0(pv.laagste.mediaan)} tot ${euro0(pv.hoogste.mediaan)}`, bron: "data",
      uitleg: `Mooihuus legt sinds ${new Date(pv.vanaf).toLocaleDateString("nl-NL")} elke dag de vanaf-prijzen per nacht op dit park vast (${pv.dagen} dagen gemeten). De mediaan was het laagst in ${mnd(pv.laagste.maand)} (${euro0(pv.laagste.mediaan)}) en het hoogst in ${mnd(pv.hoogste.maand)} (${euro0(pv.hoogste.mediaan)}).` });
  }
  return { ok: true, invoer: inv, niveauPrijs, aantalHuur: set.length, niveauWaarde, aantalKoop, waarde, waardeBron, scenarios, regels, datum,
    seizoen: inv.cbs?.maanden };
}

export const fmt = { euro0, pct };
