// Interne dagelijkse scheduler — draait binnen het Node-proces van de server.
//
// Doet één keer per kalenderdag (UTC): de database-back-up en de verloop-/
// verlengcheck. Een datumstempel op het volume voorkomt dubbel draaien, ook
// over herstarts/deploys heen. Nooit fataal: fouten worden opgevangen zodat de
// server blijft draaien.

import fs from "fs";
import path from "path";
import { maakBackup } from "./backup";
import { eboekhoudenEnabled, syncBetalingen } from "./eboekhouden";
import { verwerkVerlopendeAdvertenties } from "./verlenging";
import { metricoolEnabled, scheduleInstagramPost, volgendeSlot } from "./metricool";
import { instagramEnabled, postToInstagram } from "./instagram";
import { getBlogPosts } from "./blog";
import { addBlogPost, addSocialPost, getSocialPosts, updateSocialPost, getListing, getListings, updateListing } from "./db";
import { genereerBlogpost } from "./blog-generator";
import { genereerSocialCaption } from "./social-caption";
import { vraagAnthropic } from "./anthropic";
import { stijlPrompt, zonderStreepjes } from "./social-stijl";
import { syncMarinaparken } from "./marinaparken-feed";
import { syncAlleTradeTracker } from "./tradetracker-feed";
import { syncKolibri } from "./feed-import";
import { kolibriGeconfigureerd } from "./kolibri";
import { HUUSMEESTERS_CATEGORIEEN, huusmeesterSlug } from "./partners";
import { COMPANY } from "./company";
import { sendEmail, renderSimpel } from "./email";
import { guusBeltJasper } from "./guus-bel";
import { draaiOpruimen } from "./opruimen";
import { guusDagoverzicht, guusOverzichtHtml } from "./guus-overzicht";
import { draaiFraudewachter } from "./fraude";

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
const STAMP_FILE = path.join(DATA_DIR, "last-onderhoud.txt");
const BLOG_STAMP = path.join(DATA_DIR, "last-blog.txt");
const FEED_STAMP = path.join(DATA_DIR, "last-feeds.txt");
const KOLIBRI_STAMP = path.join(DATA_DIR, "last-kolibri.txt");
const SOCIAL_ROT_STAMP = path.join(DATA_DIR, "social-rotatie.txt");
const GEPLAND_TOT_STAMP = path.join(DATA_DIR, "social-gepland-tot.txt");
const GUUS_MAIL_STAMP = path.join(DATA_DIR, "last-guus-mail.txt");
// Ontvanger + tijdstip van Guus' ochtendmail (werkdagen, vanaf dit tijdstip).
const GUUS_MAIL_AAN = process.env.GUUS_MAIL_AAN || "jasper@luytenmakelaardij.nl";
const GUUS_MAIL_MINUUT = 7 * 60 + 45; // 07:45 Amsterdam (vóór Max' belletje om 08:05)
const WERKDAGEN = new Set(["Mon", "Tue", "Wed", "Thu", "Fri"]);
const WEKEN_VOORUIT = 3; // contentkalender zoveel weken vooruit gevuld houden
const INTERVAL = 30 * 60 * 1000; // elke 30 minuten kijken of het al gedraaid is
const WEEK = 7 * 24 * 60 * 60 * 1000;
const FEED_INTERVAL = 6 * 60 * 60 * 1000; // huurfeeds elke 6 uur verversen
const KOLIBRI_INTERVAL = 2 * 60 * 1000; // Kolibri elke 2 min synchroniseren (nieuw aanbod snel oppikken + factuur eruit)

function vandaag(d = new Date()): string {
  return d.toISOString().slice(0, 10); // YYYY-MM-DD (UTC)
}

function alGedraaidVandaag(): boolean {
  try {
    return fs.existsSync(STAMP_FILE) && fs.readFileSync(STAMP_FILE, "utf8").trim() === vandaag();
  } catch {
    return false;
  }
}

function markeer(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(STAMP_FILE, vandaag(), "utf8");
  } catch {
    /* niet fataal */
  }
}

// Wekelijkse blog: genereert één nieuw artikel als er ≥7 dagen zijn verstreken
// sinds de laatste (of als er nog nooit een gegenereerd is).
function blogNodig(nu: Date): boolean {
  try {
    if (!fs.existsSync(BLOG_STAMP)) return true;
    const laatst = new Date(fs.readFileSync(BLOG_STAMP, "utf8").trim()).getTime();
    return nu.getTime() - laatst >= WEEK;
  } catch {
    return true;
  }
}
let bezigBlog = false;
async function draaiBlog(nu: Date): Promise<void> {
  if (bezigBlog || !blogNodig(nu)) return;
  bezigBlog = true;
  try {
    await genereerEnBewaarBlog(nu);
  } finally {
    bezigBlog = false;
  }
}
async function genereerEnBewaarBlog(nu: Date): Promise<void> {
  const bestaand = getBlogPosts();
  const titels = bestaand.map((p) => p.titel).slice(0, 40);
  const post = await genereerBlogpost(titels, bestaand.length, nu);
  if (post) {
    addBlogPost(post);
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(BLOG_STAMP, nu.toISOString(), "utf8");
    } catch {
      /* niet fataal */
    }
  }
}

// Huurfeeds (Marinaparken + TradeTracker/Glampings/TopParken) op de achtergrond
// verversen — bewust NIET op een bezoekerspagina, zodat een grote of trage feed
// nooit meer een verzoek of de healthcheck kan blokkeren.
function feedsNodig(nu: Date): boolean {
  try {
    if (!fs.existsSync(FEED_STAMP)) return true;
    const laatst = new Date(fs.readFileSync(FEED_STAMP, "utf8").trim()).getTime();
    return nu.getTime() - laatst >= FEED_INTERVAL;
  } catch {
    return true;
  }
}
let bezigFeeds = false;
async function draaiFeeds(nu: Date): Promise<void> {
  if (bezigFeeds || !feedsNodig(nu)) return;
  bezigFeeds = true;
  try {
    await syncMarinaparken().catch(() => {});
    await syncAlleTradeTracker().catch(() => {});
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(FEED_STAMP, nu.toISOString(), "utf8");
    } catch {
      /* niet fataal */
    }
  } finally {
    bezigFeeds = false;
  }
}

function kolibriNodig(nu: Date): boolean {
  try {
    if (!fs.existsSync(KOLIBRI_STAMP)) return true;
    const laatst = new Date(fs.readFileSync(KOLIBRI_STAMP, "utf8").trim()).getTime();
    return nu.getTime() - laatst >= KOLIBRI_INTERVAL;
  } catch {
    return true;
  }
}
let bezigKolibri = false;
async function draaiKolibri(nu: Date): Promise<void> {
  if (bezigKolibri || !kolibriGeconfigureerd() || !kolibriNodig(nu)) return;
  bezigKolibri = true;
  try {
    await syncKolibri().catch(() => {});
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(KOLIBRI_STAMP, nu.toISOString(), "utf8");
    } catch {
      /* niet fataal */
    }
  } finally {
    bezigKolibri = false;
  }
}

let bezigSocial = false;
// SOCIAL_KANAAL=instagram: rechtstreeks via de Instagram-API, en ALTIJD met akkoord.
// Nieuwe posts worden een concept; alleen goedgekeurde posts worden op hun tijdstip geplaatst.
const socialDirect = () => (process.env.SOCIAL_KANAAL || "").toLowerCase() === "instagram";
const isJpg = (u?: string) => !!u && /\.jpe?g(\?|$)/i.test(u);
const absoluut = (u: string) => (u.startsWith("/") ? `${SITE}${u}` : u);

async function draaiSocialDirect(): Promise<void> {
  const nu = Date.now();
  for (const post of getSocialPosts()) {
    if (post.status === "wachtrij") {
      // Betaalde of handmatige post: eerst een concept dat op akkoord wacht.
      const listing = getListing(post.listingId);
      const foto = [post.fotoUrl, ...(listing?.fotos || [])].find(isJpg);
      updateSocialPost(post.id, {
        status: "concept",
        ingeplandVoor: post.ingeplandVoor || volgendeSlot(post.prioriteit, new Date()),
        fotoUrl: foto ? absoluut(foto) : post.fotoUrl,
        notitie: foto ? undefined : "Geen JPEG-foto gevonden; Instagram accepteert alleen JPEG",
      });
      continue;
    }
    if (post.status === "concept" && post.tekst && /[—–]/.test(post.tekst)) {
      updateSocialPost(post.id, { tekst: zonderStreepjes(post.tekst) });
    }
    if (post.status !== "goedgekeurd") continue;
    if (post.ingeplandVoor && Date.parse(post.ingeplandVoor) > nu) continue;
    const listing = getListing(post.listingId);
    const caption = zonderStreepjes(post.tekst || listing?.titel || "Mooihuus");
    const foto = post.fotoUrl && isJpg(post.fotoUrl) ? absoluut(post.fotoUrl) : undefined;
    if (!foto) {
      updateSocialPost(post.id, { status: "concept", notitie: "Geen JPEG-foto; kies een andere woning of foto" });
      continue;
    }
    const r = await postToInstagram({ imageUrl: foto, caption }).catch(() => ({ ok: false, error: "verbindingsfout" } as const));
    if ((r as any).ok) {
      updateSocialPost(post.id, { status: "geplaatst", geplaatstOp: new Date().toISOString(), metricoolId: (r as any).id, notitie: undefined });
      console.log(`[social] geplaatst op Instagram: ${post.id}`);
    } else {
      // Terug naar concept, zodat het niet blijft herhalen en Jasper de fout ziet.
      updateSocialPost(post.id, { status: "concept", notitie: `Instagram: ${(r as any).error || "plaatsen mislukt"}` });
      console.warn(`[social] plaatsen mislukt ${post.id}: ${(r as any).error}`);
    }
  }
}

async function draaiSocial(): Promise<void> {
  if (socialDirect()) {
    if (bezigSocial || !instagramEnabled()) return;
    bezigSocial = true;
    try { await draaiSocialDirect(); } finally { bezigSocial = false; }
    return;
  }
  if (bezigSocial || (!instagramEnabled() && !metricoolEnabled())) return;
  bezigSocial = true;
  try {
    const wacht = getSocialPosts().filter((x) => x.status === "wachtrij");
    for (const post of wacht) {
      const listing = getListing(post.listingId);
      const caption = post.tekst || listing?.titel || "Mooihuus";
      const fotoUrl = post.fotoUrl || (listing ? `${SITE}/social/woning/${listing.id}` : undefined);
      if (instagramEnabled()) {
        const r = await postToInstagram({ imageUrl: fotoUrl, caption }).catch(() => ({ ok: false, error: "verbindingsfout" } as const));
        if ((r as any).ok) {
          updateSocialPost(post.id, { status: "geplaatst", geplaatstOp: new Date().toISOString(), metricoolId: (r as any).id, notitie: undefined });
        } else {
          updateSocialPost(post.id, { notitie: `Instagram: ${(r as any).error || "plaatsen mislukt"}` });
        }
      } else {
        const publishAt = volgendeSlot(post.prioriteit, new Date());
        const r = await scheduleInstagramPost({ tekst: caption, fotoUrl, publishAt }).catch(() => ({ ok: false, error: "verbindingsfout" } as const));
        if ((r as any).ok) {
          updateSocialPost(post.id, { status: "ingepland", metricoolId: (r as any).id, ingeplandVoor: publishAt, notitie: undefined });
        } else {
          updateSocialPost(post.id, { notitie: `Metricool: ${(r as any).error || "inplannen mislukt"}` });
        }
      }
    }
  } finally {
    bezigSocial = false;
  }
}

// Automatische (organische) Instagram-posts — vanuit ONZE app, zodat wij de
// caption 100% bepalen: altijd nette tekst met "link in bio", NOOIT een
// uitgeschreven URL. Drie keer per week (ma/wo/vr, overdag), met een MIX die
// rouleert: woning → blog-tip → Huusmeesters-categorie → woning → … Een woning
// leggen we ook als SocialPost vast, zodat die op /insta (de link-in-bio) komt.
//
// Alleen actief als SOCIAL_AUTO=1 én Metricool/Instagram gekoppeld is. Zo kunnen
// we veilig uitrollen (vlag uit = geen gedragswijziging) en pas omschakelen als
// de oude RSS-automaat in Metricool uit staat (anders zou je dubbel posten).
const SITE = COMPANY.website;
const POST_DAGEN = new Set(["Mon", "Wed", "Fri"]); // 3× per week
const SOORTEN = ["woning", "blog", "huusmeester"] as const;

function amsWeekdag(d: Date): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Amsterdam", weekday: "short" }).format(d);
}
function amsDatum(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam" }).format(d); // YYYY-MM-DD
}
function socialTag(s: string): string {
  return "#" + (s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}
function leesTeller(): number {
  try { return parseInt(fs.readFileSync(SOCIAL_ROT_STAMP, "utf8").trim(), 10) || 0; } catch { return 0; }
}
function schrijfTeller(n: number): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SOCIAL_ROT_STAMP, String(n), "utf8");
  } catch { /* niet fataal */ }
}

function blogCaptionSchoon(p: any): string {
  const intro = (p.intro || "").replace(/\s+/g, " ").trim().slice(0, 200);
  return [
    `${p.emoji || "📝"} ${p.titel}`, ``, intro, ``,
    `👉 Lees het hele artikel via de link in onze bio.`, ``,
    `#recreatiewoning #vakantiehuis #tips #mooihuus ${socialTag(p.categorie || "")}`.trim(),
  ].join("\n");
}
function huusCaptionSchoon(c: any): string {
  return [
    `🛠️ ${c.titel} voor je recreatiewoning?`, ``,
    (c.tekst || "").replace(/\s+/g, " ").trim(), ``,
    `De Huusmeesters van Mooihuus regelen het voor je — kijk via de link in onze bio.`, ``,
    `#huusmeesters #recreatiewoning #vakantiehuis #mooihuus`,
  ].join("\n");
}

// Kiest de volgende te posten woning (nog nooit gepost eerst, anders langst
// geleden gepost; uitgelichte/nieuwe krijgen voorrang).
function kiesWoning(extra?: (l: any) => boolean): any {
  const posts = getSocialPosts();
  const live = getListings().filter((l) => l.status === "live" && l.categorie !== "woonhuis" && (l.fotos?.length || 0) > 0 && (!extra || extra(l)));
  if (live.length === 0) return undefined;
  const laatst = new Map<string, string>();
  for (const p of posts) {
    const cur = laatst.get(p.listingId);
    if (!cur || p.aangemaakt > cur) laatst.set(p.listingId, p.aangemaakt);
  }
  const nooit = live.filter((l) => !laatst.has(l.id));
  return nooit.length
    ? nooit.slice().sort((a, b) =>
        (b.uitgelicht ? 1 : 0) - (a.uitgelicht ? 1 : 0) ||
        String(b.aangemaakt).localeCompare(String(a.aangemaakt)))[0]
    : live.slice().sort((a, b) =>
        String(laatst.get(a.id) || "").localeCompare(String(laatst.get(b.id) || "")))[0];
}

// Plaatst één post van de soort die bij deze rotatiestand hoort. Valt bij een
// lege soort (geen blogs/categorieën) netjes terug op een woning.
async function plaatsEenPost(teller: number, publishAt: string): Promise<{ soort: string; ok: boolean; detail: string }> {
  const soort = SOORTEN[teller % SOORTEN.length];

  if (soort === "blog") {
    const blogs = getBlogPosts();
    if (blogs.length > 0) {
      const p: any = blogs[Math.floor(teller / SOORTEN.length) % blogs.length];
      const r: any = await scheduleInstagramPost({ tekst: zonderStreepjes(blogCaptionSchoon(p)), fotoUrl: `${SITE}/social/blog/${p.slug}`, publishAt }).catch(() => ({ ok: false, error: "verbindingsfout" }));
      return { soort, ok: !!r.ok, detail: r.ok ? `blog: ${p.titel}` : `blog mislukt: ${r.error}` };
    }
  } else if (soort === "huusmeester") {
    const cats = HUUSMEESTERS_CATEGORIEEN;
    if (cats.length > 0) {
      const c: any = cats[Math.floor(teller / SOORTEN.length) % cats.length];
      const r: any = await scheduleInstagramPost({ tekst: zonderStreepjes(huusCaptionSchoon(c)), fotoUrl: `${SITE}/social/huusmeester/${huusmeesterSlug(c.titel)}`, publishAt }).catch(() => ({ ok: false, error: "verbindingsfout" }));
      return { soort, ok: !!r.ok, detail: r.ok ? `huusmeester: ${c.titel}` : `huusmeester mislukt: ${r.error}` };
    }
  }

  // Woning (ook de terugval voor een lege blog/huusmeester-soort).
  const w = kiesWoning();
  if (!w) return { soort: "woning", ok: false, detail: "geen geschikte woning" };
  const caption = (await genereerSocialCaption(w).catch(() => undefined)) || w.titel;
  const r: any = await scheduleInstagramPost({ tekst: caption, fotoUrl: `${SITE}/social/woning/${w.id}`, publishAt }).catch(() => ({ ok: false, error: "verbindingsfout" }));
  // Woning vastleggen voor /insta. 'ingepland' zodat draaiSocial 'm niet nog eens plaatst.
  addSocialPost({
    listingId: w.id, kanaal: "instagram", prioriteit: false,
    status: r.ok ? "ingepland" : "wachtrij", bron: "automatisch",
    tekst: caption, fotoUrl: w.fotos?.[0],
    metricoolId: r.ok ? r.id : undefined,
    ingeplandVoor: r.ok ? publishAt : undefined,
    notitie: r.ok ? undefined : `Metricool: ${r.error || "inplannen mislukt"}`,
  });
  return { soort: "woning", ok: !!r.ok, detail: r.ok ? `woning: ${w.titel}` : `woning mislukt: ${r.error}` };
}

// Hoeveel Amsterdam-minuten loopt de klok vóór op UTC op moment d (zomer/winter).
function amsOffsetMin(d: Date): number {
  const p: any = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Amsterdam", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }).formatToParts(d).reduce((a: any, x) => { a[x.type] = x.value; return a; }, {});
  const asWall = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((asWall - d.getTime()) / 60000);
}

// Alle ma/wo/vr 09:15 (Amsterdam) momenten die ná 'vanaf' en t/m 'tot' vallen.
function komendeSlots(vanaf: Date, tot: Date): Date[] {
  const slots: Date[] = [];
  const gezien = new Set<string>();
  for (let i = 0; i < 40; i++) {
    // Anker op 12:00 UTC per dag — ver van middernacht, dus DST-veilig.
    const anker = new Date(Date.UTC(vanaf.getUTCFullYear(), vanaf.getUTCMonth(), vanaf.getUTCDate(), 12, 0, 0) + i * 86400000);
    const ymd = amsDatum(anker);
    if (gezien.has(ymd)) continue;
    gezien.add(ymd);
    if (!POST_DAGEN.has(amsWeekdag(anker))) continue;
    const [Y, M, D] = ymd.split("-").map(Number);
    const gok = Date.UTC(Y, M - 1, D, 9, 15, 0);
    const slot = new Date(gok - amsOffsetMin(new Date(gok)) * 60000); // 09:15 Amsterdam → UTC-instant
    if (slot.getTime() > vanaf.getTime() && slot.getTime() <= tot.getTime()) slots.push(slot);
  }
  return slots;
}

// Houdt de contentkalender ~3 weken vooruit gevuld: plant op elk nog-leeg
// ma/wo/vr-slot één post in (rouleren woning/blog/huusmeester). Zo staat alles
// ruim van tevoren in Metricool én in je beheer, en kun je het nog aanpassen.
// ---- Afwisselende concepten voor directe Instagram (alleen JPEG-foto's van echte woningen) ----
const DIRECT_SOORTEN = ["woning", "tip", "huur", "park", "huusmeester"] as const;
type Concept = { listingId: string; soort: (typeof DIRECT_SOORTEN)[number]; tekst: string; fotoUrl: string; onderwerp?: string };
const jpgVan = (l: any) => (l?.fotos || []).find(isJpg) as string | undefined;
function willekeurigeFotoWoning(): any {
  const kand = getListings().filter((l) => l.status === "live" && l.categorie !== "woonhuis" && jpgVan(l));
  return kand.length ? kand[Math.floor(Math.random() * kand.length)] : undefined;
}
async function aiCaption(opdracht: string): Promise<string | undefined> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return undefined;
  const r = await vraagAnthropic(key, {
    system: "Je schrijft Instagram-captions voor Mooihuus.nl, het platform voor recreatiewoningen en vakantiehuizen in Nederland. Nederlands, warm en kort (max 600 tekens). Begin met een pakkende eerste regel. Geen verzonnen feiten of prijzen. Sluit af met 'link in bio' en 3 tot 5 hashtags.\nHuisstijl:\n" + stijlPrompt(),
    messages: [{ role: "user", content: opdracht }], max_tokens: 500, voorkeur: "haiku",
  }).catch(() => ({} as any));
  return r?.text ? zonderStreepjes(r.text.trim()) : undefined;
}
async function maakConcept(teller: number): Promise<Concept | null> {
  const soort = DIRECT_SOORTEN[teller % DIRECT_SOORTEN.length];
  const ronde = Math.floor(teller / DIRECT_SOORTEN.length);
  if (soort === "woning" || soort === "huur") {
    const doel = soort === "huur" ? "huur" : "koop";
    const w = kiesWoning((l: any) => l.doel === doel && !!jpgVan(l)) || kiesWoning((l: any) => !!jpgVan(l));
    if (!w) return null;
    const tekst = (await genereerSocialCaption(w).catch(() => undefined)) || w.titel;
    return { listingId: w.id, soort, tekst, fotoUrl: absoluut(jpgVan(w)!) };
  }
  if (soort === "park") {
    const perPark = new Map<string, any[]>();
    for (const l of getListings()) {
      if (l.status !== "live" || l.categorie === "woonhuis" || !l.park || !jpgVan(l)) continue;
      const a = perPark.get(l.park) || []; a.push(l); perPark.set(l.park, a);
    }
    const parken = Array.from(perPark.entries()).filter(([, ls]) => ls.length >= 3).sort((a, b) => b[1].length - a[1].length);
    if (!parken.length) return null;
    const [park, ls] = parken[ronde % parken.length];
    const voorbeeld = ls[0];
    const tekst = (await aiCaption(`Schrijf een caption die het park "${park}" in ${voorbeeld.provincie || "Nederland"} in de spotlight zet. Op Mooihuus staan nu ${ls.length} woningen op dit park (koop en/of huur). Noem geen voorzieningen die je niet zeker weet.`))
      || `📍 Park in de spotlight: ${park}\n\nOp Mooihuus vind je nu ${ls.length} woningen op ${park} in ${voorbeeld.provincie || "Nederland"}.\n\nBekijk ze via de link in bio.\n\n#mooihuus #vakantiepark #recreatiewoning`;
    return { listingId: voorbeeld.id, soort, tekst, fotoUrl: absoluut(jpgVan(voorbeeld)!), onderwerp: `Park in de spotlight: ${park}` };
  }
  if (soort === "tip") {
    const blogs = getBlogPosts();
    const foto = willekeurigeFotoWoning();
    if (!blogs.length || !foto) return null;
    const p: any = blogs[ronde % blogs.length];
    return { listingId: foto.id, soort, tekst: zonderStreepjes(blogCaptionSchoon(p)), fotoUrl: absoluut(jpgVan(foto)!), onderwerp: `Tip: ${p.titel}` };
  }
  // huusmeester
  const cats = HUUSMEESTERS_CATEGORIEEN;
  const foto = willekeurigeFotoWoning();
  if (!cats.length || !foto) return null;
  const c: any = cats[ronde % cats.length];
  return { listingId: foto.id, soort: "huusmeester", tekst: zonderStreepjes(huusCaptionSchoon(c)), fotoUrl: absoluut(jpgVan(foto)!), onderwerp: `Huusmeesters: ${c.titel}` };
}

let bezigOrganisch = false;
async function vulAgenda(nu: Date): Promise<void> {
  if (process.env.SOCIAL_AUTO !== "1") return;
  if (bezigOrganisch || (!metricoolEnabled() && !instagramEnabled())) return;
  bezigOrganisch = true;
  try {
    let geplandTot = 0;
    try { geplandTot = Number(fs.readFileSync(GEPLAND_TOT_STAMP, "utf8").trim()) || 0; } catch { /* leeg */ }
    const vanaf = new Date(Math.max(nu.getTime(), geplandTot));
    const tot = new Date(nu.getTime() + WEKEN_VOORUIT * 7 * 86400000);
    const slots = komendeSlots(vanaf, tot);
    if (socialDirect()) {
      // Concepten klaarzetten met afwisseling; Jasper keurt ze goed (1x per week herinnering).
      let tel = leesTeller();
      for (const slot of slots) {
        const c = await maakConcept(tel).catch((e) => { console.warn(`[social] concept mislukt: ${e}`); return null; });
        tel += 1;
        schrijfTeller(tel);
        if (!c) continue;
        addSocialPost({ ...c, kanaal: "instagram", prioriteit: false, status: "concept", bron: "automatisch", ingeplandVoor: slot.toISOString() });
        console.log(`[social] concept (${c.soort}) klaargezet voor ${slot.toISOString()}: ${c.onderwerp || c.listingId}`);
        try {
          if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
          fs.writeFileSync(GEPLAND_TOT_STAMP, String(slot.getTime()), "utf8");
        } catch { /* niet fataal */ }
      }
      return;
    }
    let teller = leesTeller();
    for (const slot of slots) {
      let res = await plaatsEenPost(teller, slot.toISOString());
      if (!res.ok && res.soort !== "woning") {
        // Een blog- of Huusmeesters-post die steeds mislukt mag de hele kalender niet
        // blokkeren: sla die soort deze keer over en probeer een woning op hetzelfde slot.
        console.warn(`[social] ${res.detail}; val terug op een woning`);
        teller += 1;
        schrijfTeller(teller);
        res = await plaatsEenPost(teller - (teller % SOORTEN.length), slot.toISOString());
      }
      if (!res.ok) { console.warn(`[social] inplannen gestopt: ${res.detail}`); break; } // volgende tick pakt het weer op
      console.log(`[social] ingepland ${slot.toISOString()}: ${res.detail}`);
      teller += 1;
      schrijfTeller(teller);
      try {
        if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
        fs.writeFileSync(GEPLAND_TOT_STAMP, String(slot.getTime()), "utf8");
      } catch { /* niet fataal */ }
    }
  } finally {
    bezigOrganisch = false;
  }
}

// Handmatig/testen: forceer nu direct één post (~15 min vooruit).
export async function forceerOrganischePost(): Promise<{ soort: string; ok: boolean; detail: string }> {
  if (!metricoolEnabled() && !instagramEnabled()) return { soort: "-", ok: false, detail: "Geen Instagram/Metricool-koppeling" };
  const teller = leesTeller();
  const res = await plaatsEenPost(teller, volgendeSlot(true, new Date()));
  if (res.ok) schrijfTeller(teller + 1);
  return res;
}

// Zet een betaalde "Blikvanger" (uitgelicht met einddatum) automatisch weer uit
// zodra de week voorbij is. Permanente uitlichting (bijv. Luyten, zonder
// uitgelichtTot) blijft ongemoeid. Nooit fataal.
function draaiUitgelicht(): void {
  const nu = Date.now();
  for (const l of getListings()) {
    if (l.uitgelicht && l.uitgelichtTot && new Date(l.uitgelichtTot).getTime() <= nu) {
      updateListing(l.id, { uitgelicht: false, uitgelichtTot: undefined });
    }
  }
}

// Minuten sinds middernacht in Amsterdam (zomer/winter-correct).
function amsMinuten(d: Date): number {
  const p: any = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Amsterdam", hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(d).reduce((a: any, x) => { a[x.type] = x.value; return a; }, {});
  return (+p.hour) * 60 + (+p.minute);
}

// Guus' ochtendmail: één keer per werkdag (ma–vr), vanaf 07:45 Amsterdam, een
// kort Mooihuus-overzicht naar Jasper. Datumstempel voorkomt dubbel sturen; het
// tijdvenster rekt mee met hoe lang het geleden is (zo pakt maandag het weekend).
let bezigGuusMail = false;
async function draaiGuusOchtendmail(nu: Date): Promise<void> {
  if (process.env.GUUS_MAIL_UIT === "1") return;
  if (bezigGuusMail) return;
  if (!WERKDAGEN.has(amsWeekdag(nu))) return;
  if (amsMinuten(nu) < GUUS_MAIL_MINUUT) return;

  let laatstIso = "";
  try { laatstIso = fs.readFileSync(GUUS_MAIL_STAMP, "utf8").trim(); } catch { /* nog nooit */ }
  if (laatstIso && amsDatum(new Date(laatstIso)) === amsDatum(nu)) return; // vandaag al gestuurd

  // Tijdvenster: sinds de vorige mail (min 24u, max 96u), anders 24u.
  let uren = 24;
  if (laatstIso) {
    const verstreken = (nu.getTime() - new Date(laatstIso).getTime()) / 3600_000;
    if (Number.isFinite(verstreken)) uren = Math.min(96, Math.max(24, Math.round(verstreken)));
  }

  bezigGuusMail = true;
  try {
    const overzicht = guusDagoverzicht(uren);
    const mail = renderSimpel("Mooihuus — ochtendoverzicht", guusOverzichtHtml(overzicht));
    await sendEmail({
      aan: GUUS_MAIL_AAN,
      onderwerp: "☀️ " + mail.onderwerp,
      soort: "alert",
      html: mail.html,
      van: `Guus <${COMPANY.email}>`,
    });
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(GUUS_MAIL_STAMP, nu.toISOString(), "utf8");
    } catch { /* niet fataal */ }
  } catch {
    /* mail mislukt — volgende tick probeert het opnieuw (stamp niet gezet) */
  } finally {
    bezigGuusMail = false;
  }
}

// Boekhouding: nieuwe facturen en creditnota's elk halfuur naar e-Boekhouden,
// als de koppeling actief is én automatisch boeken aan staat (EBOEKHOUDEN_AUTO=1).
let bezigBoekhouding = false;
async function draaiBoekhouding(): Promise<void> {
  if (bezigBoekhouding || !eboekhoudenEnabled() || process.env.EBOEKHOUDEN_AUTO !== "1") return;
  bezigBoekhouding = true;
  try {
    await syncBetalingen({ dry: false });
  } finally {
    bezigBoekhouding = false;
  }
}


// Groeimelding: bij 2.500, 3.000 en 3.500 woningen één keer een mail aan Jasper
// dat het tijd is om de database klaar te maken voor 10.000 woningen (rond
// 3.500 à 4.000 woningen past de back-up niet meer in een mail en wordt de site
// trager). Ook een waarschuwing als de back-up richting de mailgrens van 25 MB gaat.
const GROEI_STAMP = path.join(DATA_DIR, "groei-melding-v2.json"); // v2: telt alleen live woningen
const GROEI_DREMPELS = [2500, 3000, 3500];
// Guus belt op werkdagen om 10:00 en 15:00 (Amsterdam) zolang de melding openstaat,
// totdat Jasper in de mail op "Gezien" klikt.
const GROEI_BELMOMENTEN = [10 * 60, 15 * 60];

type GroeiStatus = {
  drempels: number[];
  backupWaarschuwing?: boolean;
  open?: { token: string; aantal: number; sinds: string; bevestigd?: string; gebeld: string[] };
};

function leesGroei(): GroeiStatus {
  try { return JSON.parse(fs.readFileSync(GROEI_STAMP, "utf8")); } catch { return { drempels: [] }; }
}
function schrijfGroei(g: GroeiStatus): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(GROEI_STAMP, JSON.stringify(g), "utf8");
  } catch { /* niet fataal */ }
}

// Vanuit de "Gezien"-knop in de mail: zet de openstaande melding op bevestigd.
export function bevestigGroeiMelding(token: string): boolean {
  const g = leesGroei();
  if (!g.open || !token || g.open.token !== token) return false;
  if (!g.open.bevestigd) { g.open.bevestigd = new Date().toISOString(); schrijfGroei(g); }
  return true;
}

async function draaiGroeiMelding(): Promise<void> {
  const gemeld = leesGroei();
  // Alleen woningen die nu live staan tellen mee (niet verlopen, concept of gearchiveerd).
  const aantal = getListings().filter((l) => l.status === "live").length;
  let dbMb = 0;
  try { dbMb = fs.statSync(path.join(DATA_DIR, "db.json")).size / 1024 / 1024; } catch { /* onbekend */ }

  const nieuweDrempel = GROEI_DREMPELS.filter((d) => aantal >= d && !gemeld.drempels.includes(d)).pop();
  const backupKrap = dbMb >= 18 && !gemeld.backupWaarschuwing;
  if (!nieuweDrempel && !backupKrap) return;

  const token = (Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).slice(0, 24);
  const gezienUrl = `${SITE}/api/groei/gezien?token=${token}`;
  const html = `
    <p>Hoi Jasper,</p>
    <p>In de database van Mooihuus en Woonhuus staan nu <strong>${aantal.toLocaleString("nl-NL")} woningen live</strong>. De database is ${dbMb.toFixed(1)} MB.</p>
    <p>Tijd om de site klaar te maken voor 10.000 woningen, zoals afgesproken:</p>
    <ol>
      <li>De echte database (Postgres) wordt de hoofddatabase.</li>
      <li>Zoeken en lijsten laden per pagina.</li>
      <li>Foto's naar een opslag met cache.</li>
      <li>De nachtelijke back-up naar Google Drive in plaats van mail (de mailgrens is 25 MB).</li>
      <li>Eerst een stille belastingtest met 10.000 nepwoningen op een testomgeving.</li>
    </ol>
    ${backupKrap ? "<p><strong>Let op:</strong> de back-up nadert de mailgrens van 25 MB. Zet stap 4 voorrang.</p>" : ""}
    <p>Ik bel je op werkdagen om 10:00 en 15:00 tot je hieronder op <strong>Gezien</strong> klikt.</p>
    <p style="margin:22px 0;"><a href="${gezienUrl}" style="background:#E8823B;color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:700;">Gezien, ik pak het op</a></p>
    <p>Guus</p>`;
  const mail = renderSimpel("Mooihuus groeit: tijd voor de opschaling", html);
  await sendEmail({ aan: GUUS_MAIL_AAN, onderwerp: "📈 " + mail.onderwerp, soort: "alert", html: mail.html, van: `Guus <${COMPANY.email}>` });

  if (nieuweDrempel) gemeld.drempels = GROEI_DREMPELS.filter((d) => aantal >= d);
  if (backupKrap) gemeld.backupWaarschuwing = true;
  gemeld.open = { token, aantal, sinds: new Date().toISOString(), gebeld: [] };
  schrijfGroei(gemeld);
}

// Belt Jasper zolang de groeimelding niet is bevestigd: op werkdagen om 10:00
// en 15:00, elk belmoment hooguit één keer.
let bezigGroeiBel = false;
async function draaiGroeiBellen(nu: Date): Promise<void> {
  if (bezigGroeiBel) return;
  const g = leesGroei();
  if (!g.open || g.open.bevestigd) return;
  if (!WERKDAGEN.has(amsWeekdag(nu))) return;
  const min = amsMinuten(nu);
  const moment = GROEI_BELMOMENTEN.filter((m) => min >= m && min < m + 120).pop();
  if (moment === undefined) return;
  const sleutel = `${amsDatum(nu)}-${moment}`;
  if (g.open.gebeld.includes(sleutel)) return;

  bezigGroeiBel = true;
  try {
    const aantal = g.open.aantal.toLocaleString("nl-NL");
    const r = await guusBeltJasper(
      `Hoi Jasper, met Guus van Mooihuus. Even iets belangrijks: we hebben nu ${aantal} woningen live staan. ` +
      `Het is tijd om de site klaar te maken voor tienduizend woningen, zoals je had afgesproken. ` +
      `Ik heb je er een mail over gestuurd. Klik daarin op de knop Gezien, anders blijf ik je bellen.`
    );
    if (r.ok) { g.open.gebeld.push(sleutel); schrijfGroei(g); }
  } finally {
    bezigGroeiBel = false;
  }
}

let bezig = false;
async function draaiDagelijks(): Promise<void> {
  if (bezig || alGedraaidVandaag()) return;
  bezig = true;
  try {
    await maakBackup().catch(() => {});
    await verwerkVerlopendeAdvertenties().catch(() => {});
    try { draaiUitgelicht(); } catch { /* niet fataal */ }
    try { (await import("./prijshistorie")).legPrijzenVast(); } catch { /* niet fataal */ }
    await draaiGroeiMelding().catch(() => {});
    await draaiOpruimen().catch(() => {});
    markeer(); // pas markeren als alles klaar is (crasht het eerder, dan retry volgende tick)
  } finally {
    bezig = false;
  }
}

// Eén tick: dagelijks onderhoud (back-up + verloop, 1×/dag) en de wekelijkse
// blog (1×/week), elk met een eigen ritme.
function tick(): void {
  void draaiDagelijks();
  void draaiBlog(new Date()).catch(() => {});
  void draaiFeeds(new Date()).catch(() => {});
  void draaiKolibri(new Date()).catch(() => {});
  void vulAgenda(new Date()).catch(() => {});
  void draaiSocial().catch(() => {});
  void draaiGuusOchtendmail(new Date()).catch(() => {});
  void draaiGroeiBellen(new Date()).catch(() => {});
  void draaiBoekhouding().catch(() => {});
  void draaiFraudewachter(new Date()).catch(() => {}); // alleen met FRAUDE_CHECK=test, schrijft alleen een rapport
  void import("./lm-kolibri-status").then((m) => m.controleerLmTegenKolibri()).catch(() => {});
}

let gestart = false;
export function startScheduler(): void {
  if (gestart) return;
  gestart = true;
  // Korte vertraging na opstart, dan periodiek. De eerste blog wordt dus vlak
  // na deploy gegenereerd als er die week nog geen is.
  setTimeout(tick, 20000);
  setInterval(tick, INTERVAL);
  // Kolibri vaker checken dan de 30-min-tick, zodat nieuw aanbod snel binnenkomt
  // en de factuur eruit kan. Pull-based: Kolibri stuurt zelf geen seintje.
  setInterval(() => { void draaiKolibri(new Date()).catch(() => {}); }, KOLIBRI_INTERVAL);
}
