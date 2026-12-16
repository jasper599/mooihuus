// ------------------------------------------------------------------
// Fraudewachter: controleert advertenties die particulieren zelf plaatsen
// op signalen van nep. Hij KIJKT alleen: hij zet niets offline, mailt
// niemand en past niets aan. Het resultaat komt in een rapport op het
// volume (fraude-rapport.json) dat Jasper en Max kunnen inzien.
//
// Aan/uit met env FRAUDE_CHECK:
//   (leeg of "uit") = doet niets
//   "test"          = draait één keer per week en schrijft alleen het rapport
//   "meld"          = idem, en mailt Jasper bij NIEUWE meldingen (eenmalig per advertentie)
// Offline zetten of de adverteerder mailen doet hij nooit zelf; dat beslist Jasper.
//
// Feed-woningen (makelaars via Kolibri/Realworks, partners) slaan we over:
// die komen van bekende kantoren.
// ------------------------------------------------------------------

import fs from "fs";
import path from "path";
import crypto from "crypto";
import { getListings, getUser } from "./db";
import type { Listing } from "./types";
import { sendEmail, renderSimpel } from "./email";
import { COMPANY } from "./company";

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
const RAPPORT = path.join(DATA_DIR, "fraude-rapport.json");
const STEMPEL = path.join(DATA_DIR, "last-fraude.txt");
const GEMELD = path.join(DATA_DIR, "fraude-gemeld.json");
const MELD_AAN = process.env.FRAUDE_MELD_AAN || process.env.GUUS_MAIL_AAN || "jasper@luytenmakelaardij.nl";
const INTERVAL_MS = 7 * 86400 * 1000; // één keer per week
const GEZIEN = path.join(DATA_DIR, "fraude-gezien.json"); // advertenties die al eens gecontroleerd zijn

export type FraudeNiveau = "verdacht" | "let_op";

export interface FraudeSignaal {
  soort: "foto" | "prijs" | "tekst" | "account";
  punten: number;
  uitleg: string;
}

export interface FraudeMelding {
  listingId: string;
  titel: string;
  park: string;
  prijs: number;
  doel: string;
  status: string;
  aangemaakt: string;
  eigenaar: string; // alleen een korte naam, geen contactgegevens
  score: number;
  niveau: FraudeNiveau;
  signalen: FraudeSignaal[];
}

export interface FraudeRapport {
  t: string;
  modus: string;
  gecontroleerd: number; // aantal nieuwe advertenties deze ronde
  meldingen: FraudeMelding[];
  nieuweIds?: string[];
}

export function fraudeModus(): "uit" | "test" | "meld" {
  const m = (process.env.FRAUDE_CHECK || "").toLowerCase();
  return m === "meld" ? "meld" : m === "test" ? "test" : "uit";
}

function esc(x: unknown): string {
  return String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}

// Mailt Jasper alleen over advertenties die nog niet eerder gemeld zijn (of die van niveau omhoog gingen).
async function meldNieuwe(r: FraudeRapport): Promise<void> {
  let gemeld: Record<string, FraudeNiveau> = {};
  try { gemeld = JSON.parse(fs.readFileSync(GEMELD, "utf8")); } catch { /* leeg */ }
  const nieuw = r.meldingen.filter((m) => {
    const vorig = gemeld[m.listingId];
    return !vorig || (vorig === "let_op" && m.niveau === "verdacht");
  });
  if (!nieuw.length) return;
  const blokken = nieuw.map((m) => {
    const lijst = m.signalen.map((x) => `<li>${esc(x.uitleg)}</li>`).join("");
    const link = `${COMPANY.website}/aanbod/${encodeURIComponent(m.listingId)}`;
    const prijs = m.prijs ? "€ " + m.prijs.toLocaleString("nl-NL") : "geen prijs";
    return `<div style="border:1px solid #eee;border-radius:10px;padding:12px 14px;margin:0 0 12px">
      <p style="margin:0 0 4px"><b>${m.niveau === "verdacht" ? "Verdacht" : "Let op"}</b> · score ${m.score}</p>
      <p style="margin:0 0 4px"><a href="${link}">${esc(m.titel)}</a> · ${esc(m.park)} · ${esc(prijs)} · ${esc(m.status)}</p>
      <p style="margin:0 0 6px;color:#666">Geplaatst door ${esc(m.eigenaar)}</p>
      <ul style="margin:0;padding-left:18px">${lijst}</ul></div>`;
  }).join("");
  const inleiding = `<p>De Fraudewachter vond ${nieuw.length} advertentie${nieuw.length === 1 ? "" : "s"} die je even moet bekijken. Ik heb niets offline gezet en niemand gemaild; dat beslis jij.</p>`;
  const mail = renderSimpel("Fraudewachter: even kijken", inleiding + blokken);
  await sendEmail({
    aan: MELD_AAN,
    onderwerp: `🚩 Fraudewachter: ${nieuw.length} advertentie${nieuw.length === 1 ? "" : "s"} om te bekijken`,
    soort: "alert",
    html: mail.html,
    van: `Guus <${COMPANY.email}>`,
  });
  for (const m of nieuw) gemeld[m.listingId] = m.niveau;
  fs.writeFileSync(GEMELD, JSON.stringify(gemeld), "utf8");
  console.log(`[fraude] ${nieuw.length} nieuwe melding(en) gemaild naar Jasper`);
}

// Alleen eigen advertenties van particulieren/adverteerders.
function isEigen(l: Listing): boolean {
  const bron = (l.source || "eigen").toLowerCase();
  return bron === "eigen" && !l.externalUrl;
}

// ---------- Foto's: dezelfde foto bij een andere eigenaar ----------
function fotoBestand(url: string): string | null {
  const m = /\/api\/foto\/([a-zA-Z0-9._-]+)/.exec(url || "");
  return m ? m[1] : null;
}

const hashCache = new Map<string, string>();
function fotoHash(naam: string): string | null {
  if (hashCache.has(naam)) return hashCache.get(naam)!;
  try {
    const fp = path.join(DATA_DIR, "uploads", naam);
    const st = fs.statSync(fp);
    if (!st.isFile() || st.size > 25 * 1024 * 1024) return null;
    const h = crypto.createHash("sha256").update(fs.readFileSync(fp)).digest("hex");
    hashCache.set(naam, h);
    return h;
  } catch {
    return null;
  }
}

// ---------- Prijs: ver onder de mediaan van vergelijkbaar aanbod ----------
function mediaan(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function prijsSignaal(l: Listing, alle: Listing[]): FraudeSignaal | null {
  if (!l.prijs || l.prijs <= 0) return null;
  const vergelijk = alle.filter(
    (x) => x.id !== l.id && x.doel === l.doel && x.prijs > 0 && x.status === "live"
  );
  // Liefst per m² binnen hetzelfde doel; anders per woningtype.
  if (l.m2 > 10) {
    const perM2 = vergelijk.filter((x) => x.m2 > 10).map((x) => x.prijs / x.m2);
    if (perM2.length >= 20) {
      const med = mediaan(perM2);
      const eigen = l.prijs / l.m2;
      if (med > 0 && eigen < med * 0.35) {
        return {
          soort: "prijs",
          punten: 2,
          uitleg: `Prijs per m² (${Math.round(eigen)}) is minder dan een derde van het midden van vergelijkbaar aanbod (${Math.round(med)}).`,
        };
      }
    }
  }
  const zelfdeType = vergelijk.filter((x) => (x.type || "") === (l.type || "")).map((x) => x.prijs);
  if (zelfdeType.length >= 10) {
    const med = mediaan(zelfdeType);
    if (med > 0 && l.prijs < med * 0.3) {
      return {
        soort: "prijs",
        punten: 2,
        uitleg: `Prijs is minder dan 30% van het midden voor dit type woning.`,
      };
    }
  }
  return null;
}

// ---------- Tekst: typische oplichterszinnen en contact buiten de site om ----------
const VERDACHTE_ZINNEN: [RegExp, number, string][] = [
  [/\b(western\s*union|moneygram|bitcoin|crypto|usdt|gift\s*card|cadeaukaart)\b/i, 3, "Noemt een betaalwijze die oplichters vaak gebruiken"],
  [/\b(vooraf|eerst)\s+(betalen|overmaken|storten)\b|\baanbetaling\b.*\b(voor|zonder)\s+bezichtiging\b/i, 2, "Vraagt om vooraf te betalen"],
  [/\b(sleutel|sleutels)\b.*\b(opgestuurd|per post|verzonden|toegestuurd)\b/i, 2, "Belooft de sleutel per post (bekende truc)"],
  [/\b(ik\s+ben|wij\s+zijn|zit)\s+(in\s+het\s+)?buitenland\b|\bworking\s+abroad\b/i, 1, "Eigenaar zegt in het buitenland te zitten"],
  [/\balleen\s+(via\s+)?(whatsapp|e-?mail|telegram)\b|\btelegram\b/i, 1, "Wil alleen buiten de site om contact"],
  [/\b(airbnb|booking)\s*(escrow|garantie|protection)\b/i, 2, "Verwijst naar een nep-garantie van een platform"],
];

function tekstSignalen(l: Listing, alle: Listing[]): FraudeSignaal[] {
  const t = `${l.titel || ""}\n${l.omschrijving || ""}`;
  const uit: FraudeSignaal[] = [];
  for (const [re, p, uitleg] of VERDACHTE_ZINNEN) if (re.test(t)) uit.push({ soort: "tekst", punten: p, uitleg });
  if (/\bNL\d{2}\s?[A-Z]{4}(\s?\d{2,4}){2,4}\b/i.test(t) || /\b[A-Z]{2}\d{2}(\s?[A-Z0-9]{4}){3,7}\b/.test(t))
    uit.push({ soort: "tekst", punten: 2, uitleg: "Er staat een rekeningnummer in de omschrijving" });
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(t) || /(\+|00)(?!31)\d{2,3}[\s-]?\d{6,}/.test(t))
    uit.push({ soort: "tekst", punten: 1, uitleg: "Contactgegevens (of een buitenlands nummer) in de omschrijving" });
  // Dezelfde omschrijving bij een andere eigenaar.
  const kern = (l.omschrijving || "").replace(/\s+/g, " ").trim().toLowerCase();
  if (kern.length >= 200) {
    const kopie = alle.find(
      (x) => x.id !== l.id && x.ownerId !== l.ownerId &&
        (x.omschrijving || "").replace(/\s+/g, " ").trim().toLowerCase() === kern
    );
    if (kopie) uit.push({ soort: "tekst", punten: 2, uitleg: `Omschrijving is woord voor woord gelijk aan "${kopie.titel}" van een andere eigenaar` });
  }
  return uit;
}

// ---------- Account: nieuw en meteen veel advertenties ----------
function accountSignalen(l: Listing, eigen: Listing[]): FraudeSignaal[] {
  const uit: FraudeSignaal[] = [];
  const nu = Date.now();
  const recent = eigen.filter(
    (x) => x.ownerId === l.ownerId && nu - Date.parse(x.aangemaakt || "") < 3 * 86400000
  );
  if (recent.length >= 4)
    uit.push({ soort: "account", punten: 1, uitleg: `Zelfde eigenaar plaatste ${recent.length} woningen in 3 dagen` });
  const u = getUser(l.ownerId);
  const mail = (u?.email || "").toLowerCase();
  if (/@(mail\.ru|yandex\.|proton\.me|protonmail\.|tutanota\.|guerrillamail|tempmail|10minutemail|yopmail)/.test(mail))
    uit.push({ soort: "account", punten: 1, uitleg: "Account gebruikt een anoniem of wegwerp-mailadres" });
  return uit;
}

export function controleerAlles(): FraudeRapport {
  const alle = getListings();
  const eigen = alle.filter(isEigen);
  // Kijk naar wat nog relevant is: live, wacht op betaling of concept, laatste 60 dagen of live.
  const nu = Date.now();
  // Alleen advertenties die nieuw zijn sinds de vorige ronde.
  let gezien: string[] = [];
  try { gezien = JSON.parse(fs.readFileSync(GEZIEN, "utf8")); } catch { /* eerste ronde */ }
  const al = new Set(gezien);
  const teControleren = eigen.filter(
    (l) => !al.has(l.id) && (l.status === "live" || nu - Date.parse(l.aangemaakt || "") < 60 * 86400000)
  );

  // Foto-index over ALLE advertenties (ook feeds), zodat een gestolen makelaarsfoto opvalt.
  const fotoEigenaar = new Map<string, Set<string>>();
  for (const l of alle) {
    for (const f of l.fotos || []) {
      const naam = fotoBestand(f);
      const h = naam ? fotoHash(naam) : null;
      if (!h) continue;
      if (!fotoEigenaar.has(h)) fotoEigenaar.set(h, new Set());
      fotoEigenaar.get(h)!.add(l.ownerId + "|" + l.id);
    }
  }

  const meldingen: FraudeMelding[] = [];
  for (const l of teControleren) {
    const signalen: FraudeSignaal[] = [];

    let gedeeld = 0;
    for (const f of l.fotos || []) {
      const naam = fotoBestand(f);
      const h = naam ? fotoHash(naam) : null;
      if (!h) continue;
      const andere = Array.from(fotoEigenaar.get(h) || new Set<string>()).filter((x) => !x.startsWith(l.ownerId + "|"));
      if (andere.length) gedeeld++;
    }
    if (gedeeld)
      signalen.push({ soort: "foto", punten: gedeeld >= 2 ? 3 : 2, uitleg: `${gedeeld} foto('s) staan ook bij een woning van een andere eigenaar` });

    const p = prijsSignaal(l, alle);
    if (p) signalen.push(p);
    signalen.push(...tekstSignalen(l, alle));
    signalen.push(...accountSignalen(l, eigen));

    const score = signalen.reduce((s, x) => s + x.punten, 0);
    if (score < 2) continue;
    const u = getUser(l.ownerId);
    meldingen.push({
      listingId: l.id,
      titel: l.titel,
      park: l.park,
      prijs: l.prijs,
      doel: l.doel,
      status: l.status,
      aangemaakt: l.aangemaakt,
      eigenaar: (u?.bedrijfsnaam || u?.naam || "onbekend").slice(0, 60),
      score,
      niveau: score >= 4 ? "verdacht" : "let_op",
      signalen,
    });
  }
  meldingen.sort((a, b) => b.score - a.score);
  return { t: new Date().toISOString(), modus: fraudeModus(), gecontroleerd: teControleren.length, meldingen, nieuweIds: teControleren.map((l) => l.id) } as FraudeRapport;
}

export function leesFraudeRapport(): FraudeRapport | null {
  try {
    return JSON.parse(fs.readFileSync(RAPPORT, "utf8"));
  } catch {
    return null;
  }
}

let bezig = false;
// Wordt vanuit de scheduler-tick aangeroepen. Doet niets als FRAUDE_CHECK uit staat.
export async function draaiFraudewachter(nu: Date): Promise<void> {
  if (fraudeModus() === "uit" || bezig) return;
  try {
    const laatst = Date.parse(fs.readFileSync(STEMPEL, "utf8").trim());
    if (isFinite(laatst) && nu.getTime() - laatst < INTERVAL_MS) return;
  } catch {
    /* nog nooit gedraaid */
  }
  bezig = true;
  try {
    const r = controleerAlles();
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(RAPPORT, JSON.stringify(r, null, 2), "utf8");
    fs.writeFileSync(STEMPEL, r.t, "utf8");
    // Onthoud welke advertenties gecontroleerd zijn, zodat de volgende ronde alleen nieuwe bekijkt.
    try {
      let gezien: string[] = [];
      try { gezien = JSON.parse(fs.readFileSync(GEZIEN, "utf8")); } catch { /* leeg */ }
      const set = new Set(gezien);
      for (const id of r.nieuweIds || []) set.add(id);
      fs.writeFileSync(GEZIEN, JSON.stringify(Array.from(set)), "utf8");
    } catch { /* niet fataal */ }
    console.log(`[fraude] ${r.gecontroleerd} nieuwe advertentie(s) gecontroleerd, ${r.meldingen.length} melding(en) (modus ${r.modus})`);
    if (r.modus === "meld") await meldNieuwe(r).catch((e) => console.error("[fraude] melden mislukt:", e));
  } catch (e) {
    console.error("[fraude] mislukt:", e);
  } finally {
    bezig = false;
  }
}
