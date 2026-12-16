import type { Metadata } from "next";
import { notFound } from "next/navigation";
import crypto from "crypto";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { alleParels, parelVanDeDag, perSoort, parelModus, SOORTEN, type Parel } from "@/lib/parel";
import { COMPANY } from "@/lib/company";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: "Wat een parel · De bijzonderste vakantiehuisjes van Nederland" },
  description: "Boomhutten, woonboten, molens, tiny houses en glamping: elke dag een nieuwe parel om te boeken.",
  robots: { index: false, follow: false }, // blind tot livegang
};

function sleutelOk(k?: string): boolean {
  const echt = process.env.PAREL_TEST_KEY || "";
  if (!echt || echt.length < 16 || !k) return false;
  const a = crypto.createHash("sha256").update(k).digest();
  const b = crypto.createHash("sha256").update(echt).digest();
  return crypto.timingSafeEqual(a, b);
}

const euro = (n: number) => "€ " + Math.round(n).toLocaleString("nl-NL");

function Kaart({ p, groot = false }: { p: Parel; groot?: boolean }) {
  const l = p.listing;
  const prijs = l.prijs > 1 ? `${l.doel === "huur" ? "vanaf " : ""}${euro(l.prijs)}${l.prijsSuffix ? " " + l.prijsSuffix : ""}` : "";
  return (
    <a href={p.url} target="_blank" rel={p.extern ? "sponsored nofollow noopener" : "noopener"}
      className={`card block overflow-hidden p-0 hover:shadow-lg transition-shadow ${groot ? "sm:flex" : ""}`}>
      {p.foto && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.foto} alt={l.titel} loading="lazy" className={`w-full object-cover ${groot ? "sm:w-1/2 h-64 sm:h-auto" : "h-44"}`} />
      )}
      <div className="p-4">
        <div className="text-xs font-semibold text-oranje-dk">{p.soort.emoji} {p.soort.naam}</div>
        <div className={`font-display font-bold text-bosgroen-dk ${groot ? "text-2xl" : "text-lg"} leading-tight`}>{l.titel}</div>
        <div className="text-sm text-grijs">{[l.park, l.provincie].filter(Boolean).join(", ")}{l.personen ? ` · ${l.personen} personen` : ""}</div>
        {groot && l.omschrijving && <p className="text-sm text-inkt mt-2 line-clamp-4">{l.omschrijving}</p>}
        <div className="flex items-center justify-between mt-3">
          <span className="font-semibold">{prijs}</span>
          <span className="btn btn-green text-sm">{p.knop}</span>
        </div>
        {l.bronLabel && <div className="text-xs text-grijs mt-1">{l.bronLabel}</div>}
      </div>
    </a>
  );
}

export default async function ParelPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const modus = parelModus();
  if (modus === "uit") notFound();
  const k = (Array.isArray(searchParams.k) ? searchParams.k[0] : searchParams.k) || "";
  if (modus === "test") {
    const session = await getServerSession(authOptions);
    const beheer = (session?.user as any)?.rol === "beheerder";
    if (!beheer && !sleutelOk(k)) notFound();
  }
  const kies = (Array.isArray(searchParams.soort) ? searchParams.soort[0] : searchParams.soort) || "";
  const parels = alleParels();
  const vandaag = parelVanDeDag(parels);
  const groepen = perSoort(kies ? parels.filter((p) => p.soort.slug === kies) : parels, kies ? 60 : 6);
  const qs = (s: string) => `?${new URLSearchParams({ ...(k ? { k } : {}), ...(s ? { soort: s } : {}) }).toString()}`;

  return (
    <div className="max-w-5xl">
      {modus === "test" && (
        <p className="mb-4 rounded-lg bg-amber-100 text-amber-900 px-3 py-2 text-sm">
          Testversie van wateenparel.nl: alleen zichtbaar met de testlink, niet vindbaar in Google. {parels.length} parels gevonden.
        </p>
      )}
      <h1 className="font-display font-extrabold text-4xl text-bosgroen-dk">Wat een parel</h1>
      <p className="text-grijs mb-5">De bijzonderste vakantiehuisjes van Nederland. Elke dag een nieuwe.</p>

      <nav className="flex flex-wrap gap-2 mb-6">
        <a href={qs("")} className={`rounded-full px-3 py-1 text-sm border ${!kies ? "bg-bosgroen-dk text-white" : "border-zand"}`}>Alles</a>
        {SOORTEN.map((s) => (
          <a key={s.slug} href={qs(s.slug)} className={`rounded-full px-3 py-1 text-sm border ${kies === s.slug ? "bg-bosgroen-dk text-white" : "border-zand"}`}>{s.emoji} {s.naam}</a>
        ))}
      </nav>

      {!kies && vandaag && (
        <section className="mb-10">
          <h2 className="font-display font-bold text-xl text-bosgroen-dk mb-2">✨ Parel van de dag</h2>
          <Kaart p={vandaag} groot />
        </section>
      )}

      {groepen.map((g) => (
        <section key={g.soort.slug} className="mb-10">
          <div className="flex items-baseline justify-between mb-2">
            <h2 className="font-display font-bold text-xl text-bosgroen-dk">{g.soort.emoji} {g.soort.naam} <span className="text-grijs font-normal text-base">· {g.soort.zin}</span></h2>
            {!kies && <a href={qs(g.soort.slug)} className="text-sm text-oranje-dk">Alles bekijken →</a>}
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {g.parels.map((p) => <Kaart key={p.listing.id} p={p} />)}
          </div>
        </section>
      ))}

      {!parels.length && <div className="card">Nog geen parels gevonden in het aanbod.</div>}

      <footer className="text-xs text-grijs border-t border-zand pt-4 mt-8 space-y-1">
        <p>Wat een parel toont huisjes van verhuurpartners en uit het aanbod van Mooihuus.nl. Boek je via een knop naar een verhuurder, dan ontvangen wij mogelijk een vergoeding van die partner. Jij betaalt daardoor niets extra. Prijzen zijn vanaf-prijzen van de verhuurder en kunnen per periode verschillen; de verhuurder bepaalt de actuele prijs en voorwaarden.</p>
        <p>Wat een parel is een dienst van {COMPANY.handelsnaam}, een handelsnaam van {COMPANY.bv}, {COMPANY.adres}, {COMPANY.postcode}, KvK {COMPANY.kvk}.</p>
      </footer>
    </div>
  );
}
