 
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import Link from "next/link";
import { getListing, getUser, getVerwijderdeWoning } from "@/lib/db";
import { PROVINCIES, provincieSlug } from "@/lib/provincies";
import { gradient, euro, prijsSuffix, grondInfo, embedVideoUrl, openhuisInfo } from "@/lib/format";
import { getLocale } from "@/lib/i18n-server";
import { t, localeHref, vertaalType } from "@/lib/i18n";
import { COMPANY } from "@/lib/company";
import { suggestUitjes } from "@/lib/uitjes";
import { LeadForm } from "./LeadForm";
import { ShareButtons } from "@/components/ShareButtons";
import { FavButton } from "@/components/FavButton";
import { BezichtigingForm } from "@/components/BezichtigingForm";
import { MaandlastenCalculator } from "@/components/MaandlastenCalculator";
import { VertaalOmschrijving } from "@/components/VertaalOmschrijving";
import { FotoGalerij } from "@/components/FotoGalerij";
import { huidigeSite } from "@/lib/site-server";
import { categorieVan, siteVoorCategorie, woningUrl } from "@/lib/site";
 
export const dynamic = "force-dynamic";

// Maakt van een fotopad een geldige absolute URL. Eigen uploads zijn relatief
// (/api/foto/…) en krijgen het domein ervoor; feed-foto's (TopParken, Glampings,
// Marinaparken) zijn al volledige http(s)-URL's en blijven ongewijzigd — anders
// ontstaat een ongeldige URL zoals "https://www.mooihuus.nlhttps://…".
function fotoAbsoluut(foto: string): string {
  return /^https?:\/\//i.test(foto) ? foto : `${COMPANY.website}${foto}`;
}

export async function generateMetadata({ params }: { params: { id: string } }): Promise<Metadata> {
  const l = getListing(params.id);
  if (!l) return { title: "Woning niet gevonden" };
  const soort = l.doel === "huur" ? "te huur" : "te koop";
  const title = `${l.titel}: ${l.type} ${soort} in ${l.provincie}`;
  const woonhuis = categorieVan(l) === "woonhuis";
  const description = (woonhuis
    ? `${l.type} ${soort} in ${l.provincie}${l.m2 ? `, ${l.m2} m²` : ""}. ${euro(l.prijs)}. ${l.omschrijving}`
    : `${l.type} ${soort} in ${l.provincie}${l.park ? ` (${l.park})` : ""}${l.personen ? `, voor ${l.personen} personen` : ""}${l.m2 ? `, ${l.m2} m²` : ""}. ${euro(l.prijs)}. ${l.omschrijving}`
  ).slice(0, 300);
  return {
    title,
    description,
    // Canoniek altijd op de juiste etalage (Mooihuus of Woonhuus).
    alternates: { canonical: woningUrl(l) },
    // Externe (affiliate) huurwoningen: dunne, niet-eigen content — niet indexeren
    // (de doorlink wél volgen). Eigen woningen gewoon indexeerbaar.
    robots: l.externalUrl ? { index: false, follow: true } : undefined,
    openGraph: {
      title,
      description,
      type: "website",
      url: woningUrl(l),
      images: l.fotos && l.fotos.length ? [fotoAbsoluut(l.fotos[0])] : undefined,
    },
  };
}
 
export default function ListingDetail({ params }: { params: { id: string } }) {
  const listing = getListing(params.id);
  if (!listing) {
    // Opgeruimde woning (bewaartermijn verstreken): stuur door naar vergelijkbaar aanbod.
    const weg = getVerwijderdeWoning(params.id);
    if (weg) permanentRedirect(weg.categorie === "woonhuis" ? "/woonhuis-zoeken" : weg.provincie && PROVINCIES.includes(weg.provincie as any) ? `/te-koop/${provincieSlug(weg.provincie)}` : "/te-koop");
    return notFound();
  }
  // Staat de woning op de andere etalage (woonhuis op Mooihuus of andersom),
  // dan permanent doorsturen naar het juiste domein.
  const woonhuis = categorieVan(listing) === "woonhuis";
  // Gewone huurwoningen bieden we niet aan.
  if (woonhuis && listing.doel === "huur") return notFound();
  if (siteVoorCategorie(categorieVan(listing)) !== huidigeSite()) permanentRedirect(woningUrl(listing));
  const locale = getLocale();
  const owner = getUser(listing.ownerId);
  const zakelijk = owner?.type === "zakelijk";
  // Externe (feed-/affiliate-)woningen niet aan onze eigen accounts toeschrijven —
  // Luyten verhuurt bijvoorbeeld niet, dus die huur-feeds tonen hun eigen bron
  // ("via Glampings.com" e.d.) in plaats van "Aangeboden door Luyten Makelaardij".
  const aanbieder = !listing.externalUrl && zakelijk ? owner?.bedrijfsnaam || owner?.naam : undefined;
  const feedBron = listing.externalUrl ? listing.bronLabel : undefined;
 
  // Woningaanbod (geen webwinkel-product): zo verwacht Google geen verzend-,
  // retour- of reviewgegevens.
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "RealEstateListing",
    name: listing.titel,
    description: listing.omschrijving,
    url: woningUrl(listing),
    image: listing.fotos && listing.fotos.length ? [fotoAbsoluut(listing.fotos[0])] : undefined,
    about: {
      "@type": woonhuis ? "House" : "Accommodation",
      name: listing.titel,
      address: { "@type": "PostalAddress", addressRegion: listing.provincie, addressCountry: "NL" },
    },
    offers: {
      "@type": "Offer",
      price: listing.prijs,
      priceCurrency: "EUR",
      businessFunction: listing.doel === "huur" ? "https://purl.org/goodrelations/v1#LeaseOut" : "https://purl.org/goodrelations/v1#Sell",
      url: woningUrl(listing),
    },
  };
 
  return (
    <div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <Link href={localeHref(locale, "/")} className="text-sm text-bosgroen hover:underline">{t(locale, "listing.back")}</Link>
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr] mt-3">
        <div>
          <FotoGalerij fotos={listing.fotos ?? []} titel={listing.titel} bg={gradient(listing.kleur)}>
            <span className={`absolute top-3 left-3 text-white font-display font-semibold text-xs px-3 py-1 rounded-full ${listing.status === "verkocht" ? "bg-oranje" : "bg-bosgroen"}`}>
              {listing.status === "verkocht" ? t(locale, "card.verkocht") : listing.doel === "huur" ? t(locale, "home.huur") : t(locale, "home.koop")}
            </span>
            {grondInfo(listing.grond) && (
              <span
                className={`absolute bottom-3 left-3 text-white font-display font-semibold text-xs px-3 py-1 rounded-full ${
                  grondInfo(listing.grond)!.eigen ? "bg-bosgroen-dk" : "bg-inkt/85"
                }`}
              >
                {grondInfo(listing.grond)!.eigen ? `🌳 ${t(locale, "card.eigenGrond")}` : `🔑 ${grondInfo(listing.grond)!.label}`}
              </span>
            )}
          </FotoGalerij>
          <h1 className="font-display font-extrabold text-2xl text-bosgroen-dk mt-4">{listing.titel}</h1>
          <div className="text-grijs">{[vertaalType(locale, listing.type), woonhuis ? listing.postcode : listing.park, listing.provincie].filter(Boolean).join(" · ")}</div>
          {aanbieder && (
            <div className="text-sm text-grijs mt-1">
              {t(locale, "listing.aangebodenDoor")} <span className="font-semibold text-bosgroen-dk">{aanbieder}</span>
              {locale === "nl" && <span> (makelaar of bedrijf)</span>}
            </div>
          )}
          {!listing.externalUrl && !zakelijk && locale === "nl" && (
            <div className="text-sm text-grijs mt-1">
              Aangeboden door een <span className="font-semibold text-bosgroen-dk">particulier</span>.{" "}
              <a href="/disclaimer" className="underline">Let op: bij koop van een particulier gelden de regels voor consumentenbescherming niet.</a>
            </div>
          )}
          {feedBron && (
            <div className="text-sm text-grijs mt-1">
              Aanbod <span className="font-semibold text-bosgroen-dk">{feedBron}</span>
            </div>
          )}
          <div className="flex gap-2 flex-wrap mt-3">
            {listing.personen ? <span className="pill">{listing.personen} {t(locale, "listing.persons")}</span> : null}
            {listing.m2 ? <span className="pill">{listing.m2} m²</span> : null}
            <span className="pill">{vertaalType(locale, listing.type)}</span>
          </div>
          {(() => {
            const oh = openhuisInfo(listing);
            if (!oh || !oh.aankomend) return null;
            return (
              <div className="mt-4 rounded-2xl bg-oranje text-white p-4 flex items-center gap-3 flex-wrap">
                <div className="text-3xl">🏠</div>
                <div>
                  <div className="font-display font-extrabold text-lg">{t(locale, "det.openHuis")} — {oh.label}</div>
                  <div className="text-sm text-white/90">{oh.van && oh.tot ? t(locale, "det.openHuisTijd").replace("{van}", oh.van).replace("{tot}", oh.tot) : t(locale, "det.openHuisAlgemeen")} {t(locale, "det.openHuisAanmelden")}</div>
                </div>
              </div>
            );
          })()}
 
          <VertaalOmschrijving text={listing.omschrijving} />
 
          {(() => {
            const embed = embedVideoUrl(listing.videoUrl);
            if (!embed) return null;
            return (
              <div className="mt-6">
                <h2 className="font-display font-bold text-lg text-bosgroen-dk mb-2">🎬 {t(locale, "det.video")}</h2>
                <div className="relative w-full rounded-2xl overflow-hidden border border-lijn" style={{ paddingTop: "56.25%" }}>
                  <iframe
                    src={embed}
                    title={`Rondleiding ${listing.titel}`}
                    className="absolute inset-0 w-full h-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen; xr-spatial-tracking"
                    allowFullScreen
                  />
                </div>
              </div>
            );
          })()}
 
          {listing.plattegrond && (
            <div className="mt-6">
              <h2 className="font-display font-bold text-lg text-bosgroen-dk mb-2">📐 {t(locale, "det.plattegrond")}</h2>
              {/\.pdf($|\?)/i.test(listing.plattegrond) ? (
                <a href={listing.plattegrond} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">{t(locale, "det.plattegrondPdf")}</a>
              ) : (
                <a href={listing.plattegrond} target="_blank" rel="noopener noreferrer" className="block">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={listing.plattegrond} alt={`Plattegrond ${listing.titel}`} loading="lazy" decoding="async" className="rounded-2xl border border-lijn max-h-[520px] w-auto" />
                </a>
              )}
            </div>
          )}
 
          {(() => {
            const rows: [string, string][] = [];
            rows.push([t(locale, "det.type"), vertaalType(locale, listing.type)]);
            if (listing.bouwjaar) rows.push([t(locale, "det.bouwjaar"), String(listing.bouwjaar)]);
            if (listing.m2) rows.push([t(locale, "det.woonopp"), `${listing.m2} m²`]);
            if (listing.perceel) rows.push([t(locale, "det.perceel"), `${listing.perceel} m²`]);
            if (listing.slaapkamers) rows.push([t(locale, "det.slaapkamers"), String(listing.slaapkamers)]);
            if (listing.personen) rows.push([t(locale, "det.maxPersonen"), String(listing.personen)]);
            if (listing.grond) rows.push([t(locale, "det.grond"), listing.grond]);
            if (listing.energielabel) rows.push(["Energielabel", listing.energielabel]);
            if (listing.kosten) rows.push(["Kosten", listing.kosten]);
            rows.push([t(locale, "det.aangebodenAls"), listing.doel === "huur" ? t(locale, "det.teHuur") : t(locale, "det.teKoop")]);
            return (
              <div className="mt-6">
                <h2 className="font-display font-bold text-lg text-bosgroen-dk mb-2">{t(locale, "det.kenmerken")}</h2>
                <dl className="bg-white border border-lijn rounded-2xl overflow-hidden">
                  {rows.map(([k, v], i) => (
                    <div key={k} className={`flex justify-between gap-4 px-4 py-2.5 text-sm ${i % 2 ? "bg-creme" : ""}`}>
                      <dt className="text-grijs">{k}</dt>
                      <dd className="font-semibold text-inkt text-right">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            );
          })()}
          {!woonhuis && (() => {
            const uitjes = listing.uitjes && listing.uitjes.length > 0 ? listing.uitjes : suggestUitjes(listing.provincie);
            return (
              <div className="mt-6">
                <h2 className="font-display font-bold text-lg text-bosgroen-dk mb-2">{t(locale, "listing.uitjes")}</h2>
                <div className="flex flex-wrap gap-2">
                  {uitjes.map((u) => (
                    <span key={u} className="pill">📍 {u}</span>
                  ))}
                </div>
              </div>
            );
          })()}
        </div>
 
        <aside>
          <div className="card">
            <div className="font-display font-extrabold text-2xl text-oranje-dk">
              {euro(listing.prijs)}
              {prijsSuffix(listing) && <span className="text-grijs font-semibold text-base ml-1.5">{prijsSuffix(listing)}</span>}
            </div>
            {listing.externalUrl ? (
              // Externe (feed-/affiliate-)verhuurwoning: Mooihuus is doorverwijzer,
              // niet de verhuurder. Beschikbaarheid, vragen én boeken lopen via de
              // partner — dus geen contactformulier naar ons, maar een doorlink
              // (met kliktelling + affiliate-tracking via /api/klik).
              <>
                <div className="text-sm font-semibold mb-1 mt-3">Interesse in deze woning?</div>
                <p className="text-xs text-grijs mb-3">
                  Deze woning wordt aangeboden {feedBron || "via onze partner"}. Bekijk beschikbaarheid, stel je vraag en boek rechtstreeks bij de aanbieder.
                </p>
                <a href={`/api/klik?id=${listing.id}`} target="_blank" rel="noopener noreferrer sponsored" className="btn w-full">
                  Bekijk &amp; boek {feedBron || "bij de aanbieder"} →
                </a>
              </>
            ) : (
              <>
                <div className="text-sm font-semibold mb-1 mt-3">{t(locale, zakelijk ? "listing.contactZakelijk" : "listing.contactTitle")}</div>
                <p className="text-xs text-grijs mb-3">{t(locale, zakelijk ? "listing.directZakelijk" : "listing.direct")}</p>
                <LeadForm listingId={listing.id} zakelijk={zakelijk} />
                {listing.doel !== "huur" && (
                  <div className="mt-3 pt-3 border-t border-lijn">
                    <BezichtigingForm listingId={listing.id} />
                  </div>
                )}
              </>
            )}
          </div>
          <div className="card mt-4 flex flex-col gap-3">
            <FavButton id={listing.id} variant="inline" />
            <ShareButtons title={listing.titel} />
            <Link href={localeHref(locale, `/aanbod/${listing.id}/brochure`)} className="btn btn-ghost text-sm">📄 {t(locale, "det.brochure")}</Link>
          </div>
          {listing.doel !== "huur" && <MaandlastenCalculator prijs={listing.prijs} />}
        </aside>
      </div>
    </div>
  );
}

