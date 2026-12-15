import { getListings, getLiveListings, getLeads, getPayments, getListing, getPageviews } from "./db";
import { berekenStats, bronLabel, type MooihuusStats } from "./stats";
import { euro } from "./money";

// ------------------------------------------------------------------
// Extra cijfers voor het tv-dashboard op kantoor (/tv). Bovenop de
// gewone kerncijfers: doelen (10 nieuwe woningen per week, € 150.000
// omzet per jaar, 4.000 woningen) en een feed van recente activiteit.
// Bewust geen persoonsgegevens (namen, e-mail, telefoon) van leads:
// het scherm hangt zichtbaar op kantoor.
// ------------------------------------------------------------------

export const TV_DOELEN = {
  nieuwPerWeek: 10,
  omzetPerJaar: 150000,
  woningenTotaal: 4000,
};

export interface TvActiviteit {
  soort: "woning" | "lead" | "betaling";
  tekst: string;
  sub: string;
  tijd: string; // ISO
}

export interface TvStats {
  basis: MooihuusStats;
  nieuwWeek: number;
  nieuwVorigeWeek: number;
  omzetJaar: number;
  dagen: { label: string; woningen: number; leads: number; bezoekers: number }[]; // laatste 14 dagen
  liveNu: number; // unieke bezoekers in de laatste 5 minuten
  uniekVandaag: number;
  perUur: { uur: number; bezoekers: number }[]; // vandaag, 0 t/m huidig uur
  activiteit: TvActiviteit[];
}

const DAG = 24 * 60 * 60 * 1000;
const t = (s?: string) => (s ? Date.parse(s) : NaN);

export function berekenTvStats(): TvStats {
  const basis = berekenStats();
  const now = Date.now();
  const alle = getListings();
  const leads = getLeads();
  const betaald = getPayments().filter((p) => p.status === "paid");
  const pv = getPageviews();
  const uniek = (van: number, tot: number) => {
    const set = new Set<string>();
    for (const v of pv) {
      const x = t(v.datum);
      if (isFinite(x) && x >= van && x < tot) set.add(v.vid || v.id);
    }
    return set.size;
  };
  const liveNu = uniek(now - 5 * 60 * 1000, now + 1);

  const tussen = (iso: string | undefined, van: number, tot: number) => {
    const x = t(iso);
    return isFinite(x) && x >= van && x < tot;
  };
  const nieuwWeek = alle.filter((l) => tussen(l.aangemaakt, now - 7 * DAG, now + 1)).length;
  const nieuwVorigeWeek = alle.filter((l) => tussen(l.aangemaakt, now - 14 * DAG, now - 7 * DAG)).length;

  const startJaar = new Date(new Date().getFullYear(), 0, 1).getTime();
  const omzetJaar = betaald.reduce((s, p) => {
    const x = t(p.betaaldOp || p.aangemaakt);
    return s + (isFinite(x) && x >= startJaar ? p.bedrag || 0 : 0);
  }, 0);

  // Laatste 14 dagen, per kalenderdag.
  const dagen: TvStats["dagen"] = [];
  // Dagen en uren in Nederlandse tijd (de server draait in UTC).
  const nl = new Date(new Date(now).toLocaleString("en-US", { timeZone: "Europe/Amsterdam" }));
  const offset = nl.getTime() - new Date(new Date(now).toLocaleString("en-US", { timeZone: "UTC" })).getTime();
  const vandaag = new Date(Date.UTC(nl.getFullYear(), nl.getMonth(), nl.getDate()) - offset);
  for (let i = 13; i >= 0; i--) {
    const van = vandaag.getTime() - i * DAG;
    const tot = van + DAG;
    dagen.push({
      label: new Date(van).toLocaleDateString("nl-NL", { weekday: "short", timeZone: "Europe/Amsterdam" }).replace(".", ""),
      woningen: alle.filter((l) => tussen(l.aangemaakt, van, tot)).length,
      leads: leads.filter((l) => tussen(l.datum, van, tot)).length,
      bezoekers: uniek(van, tot),
    });
  }
  const uniekVandaag = uniek(vandaag.getTime(), now + 1);
  const perUur: TvStats["perUur"] = [];
  for (let u = 0; u <= nl.getHours(); u++) {
    const van = vandaag.getTime() + u * 60 * 60 * 1000;
    perUur.push({ uur: u, bezoekers: uniek(van, van + 60 * 60 * 1000) });
  }

  // Activiteitenfeed: nieuwe woningen, leads (alleen op woningniveau) en betalingen.
  const act: TvActiviteit[] = [];
  for (const l of getLiveListings("alle").slice().sort((a, b) => (b.aangemaakt || "").localeCompare(a.aangemaakt || "")).slice(0, 12)) {
    act.push({
      soort: "woning",
      tekst: l.titel,
      sub: [l.park || l.provincie, bronLabel(l.source || "eigen")].filter(Boolean).join(" · "),
      tijd: l.aangemaakt,
    });
  }
  for (const ld of leads.slice().sort((a, b) => (b.datum || "").localeCompare(a.datum || "")).slice(0, 12)) {
    const w = ld.listingId ? getListing(ld.listingId) : undefined;
    act.push({
      soort: "lead",
      tekst: w ? `Interesse in ${w.titel}` : "Nieuwe aanvraag",
      sub: w?.park || w?.provincie || (ld.bron ? bronLabel(ld.bron) : "Mooihuus"),
      tijd: ld.datum,
    });
  }
  for (const p of betaald.filter((p) => (p.bedrag || 0) > 0 && p.soort !== "creditnota").slice().sort((a, b) => (b.betaaldOp || b.aangemaakt || "").localeCompare(a.betaaldOp || a.aangemaakt || "")).slice(0, 8)) {
    const w = p.listingId ? getListing(p.listingId) : undefined;
    act.push({
      soort: "betaling",
      tekst: `Betaling ontvangen · ${euro(p.bedrag)}`,
      sub: w?.titel || "Mooihuus",
      tijd: p.betaaldOp || p.aangemaakt,
    });
  }
  act.sort((a, b) => (b.tijd || "").localeCompare(a.tijd || ""));

  return { basis, nieuwWeek, nieuwVorigeWeek, omzetJaar, dagen, liveNu, uniekVandaag, perUur, activiteit: act.slice(0, 5) };
}
