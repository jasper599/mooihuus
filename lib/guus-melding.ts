// Meldingen van Guus (Mooihuus) aan Jasper: als WhatsAppje via Max.
//
// Vervangt de oude belletjes van Guus (eigen 097-nummer bij Twilio, opgezegd
// dec 2026). Gebruikt voor:
//   (1) een nieuw telefonisch support-ticket;
//   (2) een nieuwe betaalde plaatsing;
//   (3) een mislukte betaling;
//   (4) de groei-alert (aantal live woningen).
//
// Mooihuus post de tekst naar Max (/intern/mooihuus-melding) met de gedeelde
// sleutel CRON_SECRET (bij Max: MOOIHUUS_CRON_KEY). Max appt Jasper; buiten
// 08:00-21:00 bewaart Max een gewone melding tot 08:00, urgent gaat direct.
// Faalt nooit hard: bij een fout gebeurt er niets en loopt de flow door.

const MAX_URL = (process.env.MAX_URL || "https://web-production-85f98.up.railway.app").replace(/\/$/, "");
const SLEUTEL = process.env.CRON_SECRET || "";

// Noodrem: zet GUUS_MELDT=0 om alle meldingen aan Jasper uit te zetten.
function meldingenAan(): boolean {
  const v = (process.env.GUUS_MELDT || "1").trim().toLowerCase();
  return !["0", "false", "nee", "uit", "off"].includes(v);
}

export async function meldJasper(
  tekst: string,
  opties: { urgent?: boolean } = {}
): Promise<{ ok: boolean; fout?: string }> {
  if (!meldingenAan()) return { ok: false, fout: "uitgeschakeld (GUUS_MELDT)" };
  if (!SLEUTEL) return { ok: false, fout: "CRON_SECRET ontbreekt" };
  const bericht = (tekst || "").trim();
  if (!bericht) return { ok: false, fout: "lege melding" };

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    const res = await fetch(`${MAX_URL}/intern/mooihuus-melding`, {
      method: "POST",
      headers: { "x-mooihuus-key": SLEUTEL, "Content-Type": "application/json" },
      body: JSON.stringify({ tekst: bericht, urgent: !!opties.urgent }),
      signal: ctrl.signal,
      cache: "no-store",
    }).finally(() => clearTimeout(timer));
    if (!res.ok) {
      const t = await res.text().catch(() => "");
      return { ok: false, fout: `Max ${res.status}: ${t.slice(0, 200)}` };
    }
    return { ok: true };
  } catch (e: any) {
    return { ok: false, fout: `verbinding mislukt: ${e?.message || e}` };
  }
}

// Start de melding zonder erop te wachten en vang alles op, zodat een trage of
// mislukte melding nooit de web-request ophoudt of laat falen.
export function meldJasperOpAchtergrond(tekst: string, opties: { urgent?: boolean } = {}): void {
  try {
    void meldJasper(tekst, opties).then((r) => {
      if (!r.ok) console.error("[guus-melding] niet verstuurd:", r.fout);
    });
  } catch (e: any) {
    console.error("[guus-melding] onverwachte fout:", e?.message || e);
  }
}
