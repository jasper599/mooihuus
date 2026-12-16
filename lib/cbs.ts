import fs from "fs";
import path from "path";

// ------------------------------------------------------------------
// Officiële CBS-cijfers (open data, CC BY 4.0) voor de Rendementscheck.
// Bezetting van slaapplaatsen op huisjesterreinen (bungalowparken) per provincie:
//   overnachtingen op huisjesterreinen (tabel 82059NED)
//   / (slaapplaatsen op huisjesterreinen (tabel 82062NED) x dagen in het jaar)
// Codes worden op titel opgezocht, zodat het blijft werken als CBS ze hernummert.
// Resultaat 30 dagen bewaard op het volume; bij een fout: null (dan aanname).
// ------------------------------------------------------------------

const BASE = "https://opendata.cbs.nl/ODataApi/OData";
const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
const FILE = path.join(DATA_DIR, "cbs-bezetting-v4.json");
const GELDIG = 30 * 24 * 60 * 60 * 1000;

export interface CbsBezetting {
  regio: string;          // bijv. "Gelderland" of "Nederland"
  jaar: string;           // bijv. "2025"
  voorlopig: boolean;     // CBS markeert recente cijfers als voorlopig (*)
  overnachtingen: number; // x 1000
  slaapplaatsen: number;
  bezettingPct: number;   // bezetting van slaapplaatsen, 0-1
  nachtenEquivalent: number; // bezettingPct x 365
  maanden?: { maand: number; aandeel: number }[]; // deel van de jaarovernachtingen per maand (0-1)
  verblijfsduur?: number;        // gemiddeld aantal nachten per gast
  aandeelBuitenland?: number;    // deel van de overnachtingen door buitenlandse gasten (0-1)
  topLanden?: { land: string; aandeel: number }[]; // grootste buitenlandse herkomstlanden
  groeiNachten?: number;         // verandering overnachtingen t.o.v. vorig jaar (bijv. 0.04 = +4%)
  groeiBedden?: number;          // verandering slaapplaatsen (aanbod) t.o.v. vorig jaar
}

type Waarde = { Key: string; Title: string };

async function haal(url: string): Promise<any> {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 12000);
  try {
    const r = await fetch(url, { signal: c.signal, cache: "no-store" });
    if (!r.ok) throw new Error(`CBS ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

async function dimensies(tabel: string): Promise<{ props: any[]; dims: Record<string, Waarde[]> }> {
  const props = (await haal(`${BASE}/${tabel}/DataProperties`)).value as any[];
  const dims: Record<string, Waarde[]> = {};
  for (const p of props) {
    if (["Dimension", "GeoDimension", "TimeDimension"].includes(p.Type)) {
      dims[p.Key] = ((await haal(`${BASE}/${tabel}/${p.Key}`)).value as any[]).map((v) => ({ Key: v.Key, Title: String(v.Title || "").trim() }));
    }
  }
  return { props, dims };
}

const schoon = (s: string) => s.toLowerCase().replace(/\(pv\)/, "").replace(/[^a-zâ]/g, "").replace("friesland", "fryslân");

function regioKey(waarden: Waarde[], provincie?: string): Waarde | undefined {
  if (provincie) {
    const p = schoon(provincie);
    const hit = waarden.find((w) => /\(PV\)/.test(w.Title) && schoon(w.Title) === p);
    if (hit) return hit;
  }
  return waarden.find((w) => w.Title === "Nederland");
}

function leesCache(): Record<string, { t: number; v: CbsBezetting | null }> {
  try { return JSON.parse(fs.readFileSync(FILE, "utf8")) || {}; } catch { return {}; }
}
function schrijfCache(c: Record<string, { t: number; v: CbsBezetting | null }>) {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(c));
  } catch { /* geen schrijfrechten */ }
}

async function berekenUitCbs(provincie?: string): Promise<CbsBezetting | null> {
  // 1) Overnachtingen op huisjesterreinen per regio en jaar.
  const a = await dimensies("82059NED");
  const logies = Object.values(a.dims).flat().find((w) => /^huisjesterrein/i.test(w.Title));
  const logiesDim = Object.keys(a.dims).find((k) => a.dims[k].some((w) => w.Key === logies?.Key));
  const woonDim = Object.keys(a.dims).find((k) => /woonland/i.test(k));
  const totaalLanden = woonDim ? a.dims[woonDim].find((w) => /^totaal/i.test(w.Title)) : undefined;
  const regA = regioKey(a.dims.RegioS || [], provincie);
  const nachtProp = a.props.find((p) => p.Type?.startsWith("Topic") && /^overnachtingen/i.test(String(p.Title || "").trim()));
  if (!logies || !logiesDim || !regA || !nachtProp) return null;

  // 2) Slaapplaatsen op huisjesterreinen (totaal accommodaties).
  const b = await dimensies("82062NED");
  const regB = regioKey(b.dims.RegioS || [], provincie);
  // In 82062NED staan de huisjesterreinen onder "Huisjesterreinen"; eerste "Slaapplaatsen" daarna = totaal.
  let inHuisjes = false;
  let slaapProp: any = null;
  for (const p of b.props) {
    const titel = String(p.Title || "").trim();
    if (!p.Key && /^huisjesterreinen/i.test(titel)) inHuisjes = true;
    else if (!p.Key && /^groepsaccommodaties|^kampeerterreinen|^hotels/i.test(titel)) inHuisjes = false;
    if (inHuisjes && p.Key && /^slaapplaatsen/i.test(titel)) { slaapProp = p; break; }
  }
  if (!regB || !slaapProp) return null;

  // 3) Laatste hele jaar waarvoor beide tabellen een getal hebben.
  // 82059NED heeft jaartotalen (JJ00); 82062NED alleen maanden (MM): daar nemen we
  // het gemiddelde aantal slaapplaatsen over de maanden van dat jaar.
  const jarenA = (a.dims.Perioden || []).filter((w) => /JJ00$/.test(w.Key)).map((w) => w.Key);
  const maandenB = (b.dims.Perioden || []).filter((w) => /MM\d\d$/.test(w.Key)).map((w) => w.Key);
  const kandidaten = jarenA.filter((j) => maandenB.filter((m) => m.startsWith(j.slice(0, 4))).length >= 10).sort().reverse().slice(0, 3);
  for (const jaar of kandidaten) {
    const fA = [`RegioS eq '${regA.Key}'`, `Perioden eq '${jaar}'`, `${logiesDim} eq '${logies.Key}'`];
    if (woonDim && totaalLanden) fA.push(`${woonDim} eq '${totaalLanden.Key}'`);
    const rA = (await haal(`${BASE}/82059NED/TypedDataSet?$filter=${encodeURIComponent(fA.join(" and "))}&$select=${nachtProp.Key}`)).value?.[0];
    const maanden = maandenB.filter((m) => m.startsWith(jaar.slice(0, 4)));
    const fB = `RegioS eq '${regB.Key}' and (${maanden.map((m) => `Perioden eq '${m}'`).join(" or ")})`;
    const rijenB = ((await haal(`${BASE}/82062NED/TypedDataSet?$filter=${encodeURIComponent(fB)}&$select=Perioden,${slaapProp.Key}`)).value || []) as any[];
    const waardenB = rijenB.map((x) => Number(x?.[slaapProp.Key])).filter((n) => n > 0);
    const nachten = Number(rA?.[nachtProp.Key]);
    const bedden = waardenB.length >= 10 ? waardenB.reduce((t, n) => t + n, 0) / waardenB.length : NaN;
    if (!(nachten > 0 && bedden > 0)) continue;
    const dagen = 365;
    const pct = (nachten * 1000) / (bedden * dagen);
    if (!(pct > 0 && pct < 1)) continue;
    const periodeTitel = (a.dims.Perioden || []).find((w) => w.Key === jaar)?.Title || jaar.slice(0, 4);
    // Seizoen: overnachtingen per maand van hetzelfde jaar en dezelfde regio.
    let maandenUit: { maand: number; aandeel: number }[] | undefined;
    try {
      const mKeys = (a.dims.Perioden || []).filter((w) => w.Key.startsWith(jaar.slice(0, 4) + "MM")).map((w) => w.Key);
      if (mKeys.length >= 12) {
        const fM = [`RegioS eq '${regA.Key}'`, `${logiesDim} eq '${logies.Key}'`, `(${mKeys.map((m) => `Perioden eq '${m}'`).join(" or ")})`];
        if (woonDim && totaalLanden) fM.push(`${woonDim} eq '${totaalLanden.Key}'`);
        const rij = ((await haal(`${BASE}/82059NED/TypedDataSet?$filter=${encodeURIComponent(fM.join(" and "))}&$select=Perioden,${nachtProp.Key}`)).value || []) as any[];
        const perM = rij.map((x) => ({ maand: Number(String(x.Perioden).slice(6, 8)), n: Number(x[nachtProp.Key]) })).filter((x) => x.maand >= 1 && x.maand <= 12 && x.n >= 0);
        const tot = perM.reduce((t, x) => t + x.n, 0);
        if (perM.length === 12 && tot > 0) maandenUit = perM.sort((x, y) => x.maand - y.maand).map((x) => ({ maand: x.maand, aandeel: x.n / tot }));
      }
    } catch { /* seizoen is optioneel */ }
    // Extra: verblijfsduur, herkomst gasten en groei t.o.v. vorig jaar.
    let extra: Partial<CbsBezetting> = {};
    try {
      const vorig = `${Number(jaar.slice(0, 4)) - 1}JJ00`;
      const gastProp = a.props.find((p) => p.Type?.startsWith("Topic") && /^gasten/i.test(String(p.Title || "").trim()));
      const fX = [`RegioS eq '${regA.Key}'`, `${logiesDim} eq '${logies.Key}'`, `(Perioden eq '${jaar}' or Perioden eq '${vorig}')`];
      const rijen = ((await haal(`${BASE}/82059NED/TypedDataSet?$filter=${encodeURIComponent(fX.join(" and "))}&$select=Perioden,${woonDim},${nachtProp.Key}${gastProp ? "," + gastProp.Key : ""}`)).value || []) as any[];
      const titelLand = (k: string) => (woonDim ? a.dims[woonDim].find((w) => w.Key === k)?.Title : "") || k;
      const dit = rijen.filter((x) => x.Perioden === jaar);
      const tot = dit.find((x) => /^totaal landen/i.test(titelLand(x[woonDim!])));
      const nl = dit.find((x) => titelLand(x[woonDim!]) === "Nederland");
      const bu = dit.find((x) => /^totaal buitenland/i.test(titelLand(x[woonDim!])));
      const nTot = Number(tot?.[nachtProp.Key]);
      if (nTot > 0) {
        if (gastProp && Number(tot?.[gastProp.Key]) > 0) extra.verblijfsduur = Math.round((nTot / Number(tot[gastProp.Key])) * 10) / 10;
        const nBu = Number(bu?.[nachtProp.Key]) || (nl ? nTot - Number(nl[nachtProp.Key]) : NaN);
        if (nBu >= 0) extra.aandeelBuitenland = nBu / nTot;
        const landen = dit
          .map((x) => ({ land: titelLand(x[woonDim!]), n: Number(x[nachtProp.Key]) }))
          .filter((x) => x.n > 0 && !/^(totaal|nederland|europa|overig|amerika|azi|afrika|australi)/i.test(x.land))
          .sort((x, y) => y.n - x.n).slice(0, 3)
          .map((x) => ({ land: x.land, aandeel: x.n / nTot }));
        if (landen.length) extra.topLanden = landen;
        const totVorig = rijen.find((x) => x.Perioden === vorig && /^totaal landen/i.test(titelLand(x[woonDim!])));
        const nVorig = Number(totVorig?.[nachtProp.Key]);
        if (nVorig > 0) extra.groeiNachten = nTot / nVorig - 1;
      }
      const mVorig = maandenB.filter((m) => m.startsWith(vorig.slice(0, 4)));
      if (mVorig.length >= 10) {
        const fV = `RegioS eq '${regB.Key}' and (${mVorig.map((m) => `Perioden eq '${m}'`).join(" or ")})`;
        const wv = (((await haal(`${BASE}/82062NED/TypedDataSet?$filter=${encodeURIComponent(fV)}&$select=Perioden,${slaapProp.Key}`)).value || []) as any[])
          .map((x) => Number(x?.[slaapProp.Key])).filter((n) => n > 0);
        if (wv.length >= 10) {
          const bedVorig = wv.reduce((t, n) => t + n, 0) / wv.length;
          if (bedVorig > 0) extra.groeiBedden = bedden / bedVorig - 1;
        }
      }
    } catch { /* extra's zijn optioneel */ }
    return {
      regio: regA.Title.replace(/\s*\(PV\)/, ""),
      jaar: jaar.slice(0, 4),
      voorlopig: /\*/.test(periodeTitel),
      overnachtingen: nachten,
      slaapplaatsen: bedden,
      bezettingPct: pct,
      nachtenEquivalent: Math.round(pct * dagen),
      maanden: maandenUit,
      ...extra,
    };
  }
  return null;
}

// Bezetting voor een provincie (valt terug op heel Nederland). Nooit fataal.
export async function cbsBezetting(provincie?: string): Promise<CbsBezetting | null> {
  const sleutel = (provincie || "nederland").toLowerCase();
  const cache = leesCache();
  const hit = cache[sleutel];
  if (hit && Date.now() - hit.t < GELDIG) return hit.v;
  let v: CbsBezetting | null = null;
  try { v = await berekenUitCbs(provincie); } catch { v = null; }
  // Bij een fout korter cachen (1 dag), zodat het snel opnieuw geprobeerd wordt.
  cache[sleutel] = { t: v ? Date.now() : Date.now() - GELDIG + 24 * 60 * 60 * 1000, v };
  schrijfCache(cache);
  return v;
}
