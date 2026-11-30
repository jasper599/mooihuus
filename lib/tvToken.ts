import crypto from "crypto";

// Kijk-token voor het tv-dashboard op kantoor (/tv?k=...).
// Het token staat als TV_DASHBOARD_TOKEN in de Railway-variabelen.
// Het geeft alleen leesrechten op /tv: geen beheer, geen data-export.
// Intrekken = de variabele wijzigen (de oude link werkt dan direct niet meer).
// Zonder variabele is /tv uit (alleen nog bereikbaar voor ingelogde beheerders).
export function tvTokenGeldig(k: string | undefined | null): boolean {
  const echt = process.env.TV_DASHBOARD_TOKEN || "";
  if (!echt || echt.length < 24 || !k) return false;
  const a = crypto.createHash("sha256").update(k).digest();
  const b = crypto.createHash("sha256").update(echt).digest();
  return crypto.timingSafeEqual(a, b);
}
