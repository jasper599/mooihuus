import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { Nav } from "@/components/Nav";
import { Wordmark } from "@/components/Wordmark";
import { Providers } from "@/components/Providers";
import { CookieBanner } from "@/components/CookieBanner";
import { ChatWidget } from "@/components/ChatWidget";
import { Analytics } from "@/components/Analytics";
import { GoogleTag } from "@/components/GoogleTag";
import { NieuwsbriefForm } from "@/components/NieuwsbriefForm";
import { ServiceWorker } from "@/components/ServiceWorker";
import { InstallPrompt } from "@/components/InstallPrompt";
import { I18nProvider } from "@/components/I18nProvider";
import { getLocale, getPathname } from "@/lib/i18n-server";
import { t, localeHref } from "@/lib/i18n";
import { COMPANY } from "@/lib/company";
import { huidigeSite, huidigeSkin, huidigMerk, type Merk } from "@/lib/site-server";
import { SkinProvider } from "@/components/SkinContext";
import { MOOIHUUS_URL, WOONHUUS_URL } from "@/lib/site";
import { WoonhuusNav } from "@/components/WoonhuusNav";
export const viewport = {
  themeColor: "#2C6B45",
};
export async function generateMetadata(): Promise<Metadata> {
  const merk = huidigMerk();
  if (merk) {
    const m = MERKEN[merk];
    return { title: { default: m.naam, template: `%s · ${m.naam}` }, applicationName: m.naam, robots: { index: false, follow: false } };
  }
  if (huidigeSite() === "mooihuus" && huidigeSkin() === "woonhuus") {
    return {
      title: { default: "Mijn Woonhuus", template: "%s · Woonhuus" },
      applicationName: "Woonhuus",
      icons: { icon: "/woonhuus-icon.png", apple: "/woonhuus-apple-icon.png" },
      robots: { index: false, follow: false },
    };
  }
  if (huidigeSite() === "woonhuus") {
    const path = getPathname();
    const title = "Woonhuus.nl: koopwoningen van makelaars en particulieren";
    const description = "Eengezinswoningen, appartementen en starterswoningen te koop in heel Nederland, aangeboden door makelaars en particulieren. Een platform van Mooihuus.";
    return {
      metadataBase: new URL(WOONHUUS_URL),
      title: { default: title, template: "%s · Woonhuus" },
      description,
      applicationName: "Woonhuus",
      manifest: "/manifest.webmanifest",
      icons: { icon: "/woonhuus-icon.png", apple: "/woonhuus-apple-icon.png" },
      alternates: { canonical: path },
      openGraph: { title, description, url: WOONHUUS_URL, siteName: "Woonhuus", locale: "nl_NL", type: "website" },
      twitter: { card: "summary_large_image", title, description },
      keywords: ["huis te koop", "woning te koop", "koopwoning", "appartement te koop", "eengezinswoning", "starterswoning"],
    };
  }
  const locale = getLocale();
  const path = getPathname();
  const title = t(locale, "meta.title");
  const description = t(locale, "meta.desc");
  return {
    metadataBase: new URL(COMPANY.website),
    title: { default: title, template: "%s · Mooihuus" },
    description,
    applicationName: "Mooihuus",
    manifest: "/manifest.webmanifest",
    icons: { icon: "/icon.png", apple: "/apple-icon.png" },
    appleWebApp: { capable: true, title: "Mooihuus", statusBarStyle: "default" },
    alternates: {
      canonical: localeHref(locale, path),
      languages: {
        nl: path,
        en: localeHref("en", path),
        de: localeHref("de", path),
        "x-default": path,
      },
    },
    openGraph: {
      title,
      description,
      url: COMPANY.website,
      siteName: "Mooihuus",
      locale: locale === "nl" ? "nl_NL" : locale === "de" ? "de_DE" : "en_US",
      type: "website",
    },
    twitter: { card: "summary_large_image", title, description },
    keywords: ["recreatiewoning", "vakantiehuis", "te koop", "te huur", "chalet", "bungalow", "tiny house", "recreatiepark"],
  };
}
export default function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = getLocale();
  const site = huidigeSite();
  const merk = huidigMerk();
  if (merk) return <MerkLayout merk={merk}>{children}</MerkLayout>;
  if (site === "woonhuus") return <WoonhuusLayout>{children}</WoonhuusLayout>;
  if (huidigeSkin() === "woonhuus") return <WoonhuusLayout account>{children}</WoonhuusLayout>;
  const orgLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Mooihuus",
    legalName: "Huus B.V.",
    url: COMPANY.website,
    email: COMPANY.email,
    slogan: "Zelf de regie, nooit alleen.",
  };
  const siteLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Mooihuus",
    url: COMPANY.website,
    inLanguage: ["nl", "en", "de"],
  };
  return (
    <html lang={locale}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Poppins:wght@600;700;800&family=Inter:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(orgLd) }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(siteLd) }} />
      </head>
      <body className="font-sans">
        <Providers>
          <I18nProvider locale={locale}>
           <SkinProvider skin="mooihuus">
            <Nav />
            <main className="max-w-6xl mx-auto px-4 py-6 min-h-[70vh]">{children}</main>
            <footer className="bg-creme border-t border-lijn mt-10">
              <div className="max-w-6xl mx-auto px-4 py-8 text-sm text-grijs">
                <Wordmark className="text-lg" />
                <p className="mt-2 max-w-xl">{t(locale, "footer.tagline")}</p>
                <div className="mt-4 max-w-md">
                  <div className="font-display font-semibold text-bosgroen-dk mb-1">📬 {t(locale, "footer.blijf")}</div>
                  <p className="text-xs mb-2">{t(locale, "footer.blijfSub")}</p>
                  <NieuwsbriefForm />
                </div>
                <nav className="mt-4 flex gap-4 flex-wrap font-semibold text-bosgroen-dk">
                  <Link href={localeHref(locale, "/te-koop")} className="hover:underline">{t(locale, "footer.teKoopProvincie")}</Link>
                  <Link href={localeHref(locale, "/openhuizen")} className="hover:underline">{t(locale, "footer.openHuizen")}</Link>
                  <Link href={localeHref(locale, "/huusmeesters")} className="hover:underline">{t(locale, "nav.huusmeesters")}</Link>
                  <Link href={localeHref(locale, "/verkocht")} className="hover:underline">{t(locale, "nav.verkocht")}</Link>
                  <Link href={localeHref(locale, "/zoeker")} className="hover:underline">{t(locale, "nav.zoeker")}</Link>
                  <Link href={localeHref(locale, "/blog")} className="hover:underline">{t(locale, "nav.blog")}</Link>
                  <Link href={localeHref(locale, "/reviews")} className="hover:underline">{t(locale, "footer.reviews")}</Link>
                  <Link href={localeHref(locale, "/ideeenbus")} className="hover:underline">{t(locale, "footer.ideeen")}</Link>
                  <Link href={localeHref(locale, "/contact")} className="hover:underline">{t(locale, "nav.contact")}</Link>
                  <Link href={localeHref(locale, "/faq")} className="hover:underline">{t(locale, "footer.faq")}</Link>
                  <Link href={localeHref(locale, "/voorwaarden")} className="hover:underline">{t(locale, "footer.voorwaarden")}</Link>
                  <Link href={localeHref(locale, "/privacy")} className="hover:underline">{t(locale, "footer.privacy")}</Link>
                  <Link href={localeHref(locale, "/cookies")} className="hover:underline">{t(locale, "footer.cookies")}</Link>
                  <Link href={localeHref(locale, "/disclaimer")} className="hover:underline">{t(locale, "footer.disclaimer")}</Link>
                  <Link href={localeHref(locale, "/woonhuis-zoeken")} className="hover:underline">Gewone woning zoeken? Woonhuus.nl</Link>
                  <Link href="/zusterplatform-woonhuus" className="hover:underline">Ons zusterplatform Woonhuus</Link>
                </nav>
                <p className="mt-4 text-xs text-grijs">
                  {t(locale, "footer.dienstVan")} <strong>Huus B.V.</strong> · {COMPANY.adres}, {COMPANY.postcode} · KvK {COMPANY.kvk} · btw {COMPANY.btw} · © {new Date().getFullYear()} Huus B.V.
                </p>
              </div>
            </footer>
            <CookieBanner />
            <ChatWidget />
            <Analytics />
            <GoogleTag />
            <ServiceWorker />
            <InstallPrompt />
           </SkinProvider>
          </I18nProvider>
        </Providers>
      </body>
    </html>
  );
}

// Woonhuus.nl: zelfde fundament (fonts, cookiebanner, statistieken), eigen
// navigatie, huisstijl (data-site) en footer met verwijzing naar Mooihuus.
function WoonhuusLayout({ children, account = false }: { children: React.ReactNode; account?: boolean }) {
  // account: accountpagina op Mooihuus.nl in Woonhuus-stijl; links gaan dan
  // terug naar Woonhuus.nl.
  const b = account ? WOONHUUS_URL : "";
  const orgLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Woonhuus",
    legalName: "Huus B.V.",
    url: WOONHUUS_URL,
    email: COMPANY.email,
    parentOrganization: { "@type": "Organization", name: "Mooihuus", url: MOOIHUUS_URL },
  };
  return (
    <html lang="nl" data-site="woonhuus">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Poppins:wght@600;700;800&family=Inter:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
        <meta name="theme-color" content="#1E3A5F" />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(orgLd) }} />
      </head>
      <body className="font-sans">
        <Providers>
          <I18nProvider locale="nl">
           <SkinProvider skin="woonhuus">
            <WoonhuusNav mooihuusUrl={MOOIHUUS_URL} basis={b} />
            {account && (
              <div className="border-b border-lijn" style={{ background: "#EEF3F8" }}>
                <div className="max-w-6xl mx-auto px-4 py-2 text-xs text-grijs flex flex-wrap gap-x-2">
                  <span className="font-semibold" style={{ color: "#1E3A5F" }}>Je Woonhuus-account</span>
                  <span>Woonhuus.nl en Mooihuus.nl delen één account. Daarom staat mooihuus.nl in de adresbalk; je woningen, facturen en berichten vind je hier.</span>
                </div>
              </div>
            )}
            <main className="max-w-6xl mx-auto px-4 py-6 min-h-[70vh]">{children}</main>
            <footer className="bg-white border-t border-lijn mt-10">
              <div className="max-w-6xl mx-auto px-4 py-8 text-sm text-grijs">
                <Wordmark className="text-lg" site="woonhuus" />
                <p className="mt-2 max-w-xl">Koopwoningen in heel Nederland, aangeboden door makelaars en particulieren. Woonhuus.nl is het zusterplatform van Mooihuus.</p>
                <nav className="mt-4 flex gap-4 flex-wrap font-semibold text-bosgroen-dk" aria-label="Footer">
                  <Link href={`${b}/te-koop`} className="hover:underline">Te koop per provincie</Link>
                  <Link href={`${b}/over-woonhuus`} className="hover:underline">Over Woonhuus</Link>
                  <Link href={`${b}/over-mooihuus`} className="hover:underline">Ons zusterplatform Mooihuus</Link>
                  <Link href={`${b}/contact`} className="hover:underline">Contact</Link>
                  <Link href={`${b}/faq`} className="hover:underline">Veelgestelde vragen</Link>
                  <Link href={`${b}/voorwaarden`} className="hover:underline">Voorwaarden</Link>
                  <Link href={`${b}/privacy`} className="hover:underline">Privacy</Link>
                  <Link href={`${b}/cookies`} className="hover:underline">Cookies</Link>
                  <Link href={`${b}/disclaimer`} className="hover:underline">Disclaimer</Link>
                </nav>
                <a href={`${MOOIHUUS_URL}/?via=mooihuus`} className="mt-5 flex items-center gap-3 rounded-xl border border-lijn bg-zand p-4 hover:shadow-sm transition-shadow">
                  <span className="font-display font-bold text-bosgroen-dk">Op zoek naar een recreatiewoning of vakantiehuis?</span>
                  <span className="ml-auto font-semibold text-bosgroen">Naar Mooihuus.nl →</span>
                </a>
                <p className="mt-4 text-xs text-grijs">
                  Woonhuus.nl en Mooihuus.nl zijn diensten van <strong>Huus B.V.</strong> · {COMPANY.adres}, {COMPANY.postcode} · KvK {COMPANY.kvk} · btw {COMPANY.btw} · © {new Date().getFullYear()} Huus B.V.
                </p>
              </div>
            </footer>
            <CookieBanner />
            <Analytics />
            <GoogleTag />
           </SkinProvider>
          </I18nProvider>
        </Providers>
      </body>
    </html>
  );
}

// Eigen merken van Huus B.V. (Rendementscheck, Wat een parel): eigen uitstraling,
// maar altijd herkenbaar als dienst van Mooihuus / Huus B.V.
const MERKEN: Record<Merk, { naam: string; tagline: string; c1: string; c2: string; bg: string; font: string; fontCss: string; logo: string }> = {
  rendement: {
    naam: "Rendement Vakantiehuisje",
    tagline: "Wat levert een vakantiehuisje echt op? Eerlijk gerekend, met de bron bij elk getal.",
    c1: "#16253F", c2: "#C9A24A", bg: "#F6F3EC",
    font: "DM+Serif+Display", fontCss: "'DM Serif Display', Georgia, serif", logo: "€",
  },
  parel: {
    naam: "Wat een parel",
    tagline: "De bijzonderste vakantiehuisjes van Nederland, elke dag een nieuwe.",
    c1: "#0F4C5C", c2: "#E07A5F", bg: "#FBF7F2",
    font: "Playfair+Display:wght@700;800", fontCss: "'Playfair Display', Georgia, serif", logo: "◍",
  },
};

function MerkLayout({ merk, children }: { merk: Merk; children: React.ReactNode }) {
  const m = MERKEN[merk];
  const css = `
  [data-merk]{background:${m.bg};}
  [data-merk] .font-display{font-family:${m.fontCss} !important;letter-spacing:-.01em;}
  [data-merk] .text-bosgroen-dk,[data-merk] .text-bosgroen{color:${m.c1} !important;}
  [data-merk] .text-oranje-dk{color:${m.c2} !important;}
  [data-merk] .bg-bosgroen{background:${m.c2} !important;}
  [data-merk] .btn-green{background:${m.c1} !important;color:#fff !important;}
  [data-merk] .btn-green:hover{filter:brightness(1.15);}
  [data-merk] .card{border-color:rgba(0,0,0,.08);box-shadow:0 1px 2px rgba(0,0,0,.04);}
  [data-merk] .border-zand{border-color:rgba(0,0,0,.12) !important;}
  `;
  return (
    <html lang="nl" data-merk={merk}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href={`https://fonts.googleapis.com/css2?family=${m.font}&family=Inter:wght@400;500;600;700&display=swap`} rel="stylesheet" />
        <meta name="theme-color" content={m.c1} />
        <style dangerouslySetInnerHTML={{ __html: css }} />
      </head>
      <body className="font-sans">
        <Providers>
          <I18nProvider locale="nl">
           <SkinProvider skin="mooihuus">
            <header style={{ background: m.c1 }}>
              <div className="max-w-5xl mx-auto px-4 py-4 flex items-center gap-3">
                <span aria-hidden style={{ background: m.c2, color: m.c1 }} className="w-9 h-9 rounded-full grid place-items-center font-bold text-lg">{m.logo}</span>
                <span className="text-white text-xl" style={{ fontFamily: m.fontCss }}>{m.naam}</span>
                <span className="ml-auto text-xs text-white/70 hidden sm:block">een dienst van Mooihuus</span>
              </div>
            </header>
            <main className="max-w-5xl mx-auto px-4 py-8 min-h-[70vh]">{children}</main>
            <footer style={{ background: m.c1 }} className="text-white/80 mt-10">
              <div className="max-w-5xl mx-auto px-4 py-8 text-sm">
                <div className="text-white text-lg" style={{ fontFamily: m.fontCss }}>{m.naam}</div>
                <p className="mt-1 max-w-xl">{m.tagline}</p>
                <nav className="mt-4 flex gap-4 flex-wrap font-semibold" aria-label="Footer">
                  <a href={`${MOOIHUUS_URL}/voorwaarden`} className="hover:underline">Voorwaarden</a>
                  <a href={`${MOOIHUUS_URL}/privacy`} className="hover:underline">Privacy</a>
                  <a href={`${MOOIHUUS_URL}/cookies`} className="hover:underline">Cookies</a>
                  <a href={`${MOOIHUUS_URL}/disclaimer`} className="hover:underline">Disclaimer</a>
                  <a href={`${MOOIHUUS_URL}/contact`} className="hover:underline">Contact</a>
                </nav>
                <a href={`${MOOIHUUS_URL}/?via=mooihuus`} className="mt-5 flex items-center gap-3 rounded-xl p-4 hover:opacity-90" style={{ background: "rgba(255,255,255,.08)" }}>
                  <span><b className="text-white">{m.naam}</b> is een dienst van <b className="text-white">Mooihuus.nl</b>, het platform voor recreatiewoningen.</span>
                  <span className="ml-auto font-semibold whitespace-nowrap" style={{ color: m.c2 }}>Naar Mooihuus.nl →</span>
                </a>
                <p className="mt-4 text-xs text-white/60">
                  {m.naam} en Mooihuus.nl zijn diensten van <strong className="text-white/80">{COMPANY.bv}</strong> · {COMPANY.adres}, {COMPANY.postcode} · KvK {COMPANY.kvk} · btw {COMPANY.btw} · © {new Date().getFullYear()} {COMPANY.bv}
                </p>
              </div>
            </footer>
            <CookieBanner />
            <Analytics />
            <GoogleTag />
           </SkinProvider>
          </I18nProvider>
        </Providers>
      </body>
    </html>
  );
}
