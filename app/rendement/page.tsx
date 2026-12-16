import type { Metadata } from "next";
import { notFound } from "next/navigation";
import crypto from "crypto";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { berekenRendement, keuzes, rendementModus, fmt, AANNAMES, type Invoer, type Bron } from "@/lib/rendement";
import { COMPANY } from "@/lib/company";
import { cbsBezetting } from "@/lib/cbs";
import { parkPrijsverloop } from "@/lib/prijshistorie";
import { marktdata } from "@/lib/marktdata";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: "Rendementscheck vakantiewoning · Rendement Vakantiehuisje" },
  description: "Indicatie van wat een vakantiewoning bij verhuur kan opleveren, met precies uitgelegd waar elk getal vandaan komt.",
  robots: { index: false, follow: false }, // blind: niet indexeren tot livegang
};

function sleutelOk(k?: string): boolean {
  const echt = process.env.RENDEMENT_TEST_KEY || "";
  if (!echt || echt.length < 16 || !k) return false;
  const a = crypto.createHash("sha256").update(k).digest();
  const b = crypto.createHash("sha256").update(echt).digest();
  return crypto.timingSafeEqual(a, b);
}

const num = (v?: string | string[]) => {
  const s = Array.isArray(v) ? v[0] : v;
  if (!s) return undefined;
  const n = Number(String(s).replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};
const str = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v)?.toString().slice(0, 80).trim() || undefined;

const BRON_LABEL: Record<Bron, { tekst: string; kleur: string }> = {
  data: { tekst: "uit data", kleur: "bg-emerald-100 text-emerald-800" },
  invoer: { tekst: "jouw invoer", kleur: "bg-sky-100 text-sky-800" },
  aanname: { tekst: "aanname", kleur: "bg-amber-100 text-amber-800" },
};

export default async function RendementPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const modus = rendementModus();
  if (modus === "uit") notFound();
  const k = str(searchParams.k);
  if (modus === "test") {
    const session = await getServerSession(authOptions);
    const beheer = (session?.user as any)?.rol === "beheerder";
    if (!beheer && !sleutelOk(k)) notFound();
  }

  const { parken, provincies } = keuzes();
  const inv: Invoer = {
    park: str(searchParams.park),
    provincie: str(searchParams.provincie),
    personen: num(searchParams.personen),
    aankoopprijs: num(searchParams.prijs),
    eigenOpbrengst: num(searchParams.opbrengst),
    vasteLasten: num(searchParams.lasten),
    eigenWeken: num(searchParams.weken),
    verhuur: str(searchParams.verhuur) === "zelf" ? "zelf" : "organisatie",
  };
  const ingevuld = !!(inv.park || inv.provincie) && !!inv.personen;
  if (ingevuld) {
    inv.cbs = await cbsBezetting(inv.provincie);
    inv.prijsverloop = parkPrijsverloop(inv.park);
    inv.markt = marktdata(inv.park, inv.provincie);
  }
  const r = ingevuld ? berekenRendement(inv) : null;

  const veld = "w-full rounded-lg border border-zand px-3 py-2 bg-white";
  return (
    <div className="max-w-3xl">
      {modus === "test" && (
        <p className="mb-4 rounded-lg bg-amber-100 text-amber-900 px-3 py-2 text-sm">
          Testversie: alleen zichtbaar met de testlink. Nog geen betaling, niet vindbaar in Google.
        </p>
      )}
      <h1 className="font-display font-extrabold text-3xl text-bosgroen-dk">Rendementscheck vakantiewoning</h1>
      <p className="text-grijs mb-6">
        Een indicatie van wat een vakantiewoning bij verhuur kan opleveren. Bij elk getal zie je of het uit data komt,
        uit jouw invoer of een aanname van ons is.
      </p>

      <form method="get" className="card space-y-3 mb-8">
        {k && <input type="hidden" name="k" value={k} />}
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-sm font-semibold">Park</span>
            <input name="park" list="parken" defaultValue={inv.park || ""} className={veld} placeholder="Naam van het park" />
            <datalist id="parken">{parken.map((p) => <option key={p} value={p} />)}</datalist>
          </label>
          <label className="block">
            <span className="text-sm font-semibold">Provincie</span>
            <select name="provincie" defaultValue={inv.provincie || ""} className={veld}>
              <option value="">Kies een provincie</option>
              {provincies.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-sm font-semibold">Aantal personen</span>
            <input name="personen" type="number" min={1} max={30} required defaultValue={inv.personen || ""} className={veld} />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">Aankoop- of vraagprijs (optioneel)</span>
            <input name="prijs" inputMode="numeric" defaultValue={inv.aankoopprijs || ""} className={veld} placeholder="bijv. 189000" />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">Vaste lasten per jaar (optioneel)</span>
            <input name="lasten" inputMode="numeric" defaultValue={inv.vasteLasten || ""} className={veld} placeholder="erfpacht, park, verzekering, OZB" />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">Weken eigen gebruik per jaar</span>
            <input name="weken" type="number" min={0} max={52} defaultValue={inv.eigenWeken ?? ""} className={veld} />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">Verhuur via</span>
            <select name="verhuur" defaultValue={inv.verhuur} className={veld}>
              <option value="organisatie">Verhuurorganisatie of park</option>
              <option value="zelf">Zelf, via een boekingsplatform</option>
            </select>
          </label>
          <label className="block">
            <span className="text-sm font-semibold">Huidige huuropbrengst per jaar (optioneel)</span>
            <input name="opbrengst" inputMode="numeric" defaultValue={inv.eigenOpbrengst || ""} className={veld} placeholder="als de woning al verhuurd wordt" />
          </label>
        </div>
        <p className="text-xs text-grijs">Vul minstens een park of een provincie in, en het aantal personen.</p>
        <button className="btn btn-green" type="submit">Bereken indicatie</button>
      </form>

      {r && !r.ok && <div className="card text-inkt">{r.fout}</div>}

      {r && r.ok && (
        <>
          <h2 className="font-display font-bold text-2xl text-bosgroen-dk mb-1">Indicatie</h2>
          <p className="text-sm text-grijs mb-3">
            Gebaseerd op {r.aantalHuur} {r.niveauPrijs}. Berekend op {new Date(r.datum).toLocaleDateString("nl-NL")}.
          </p>
          <div className="grid sm:grid-cols-3 gap-3 mb-6">
            {r.scenarios.map((s) => (
              <div key={s.naam} className="card">
                <div className="text-sm font-semibold text-grijs">{s.naam}</div>
                <div className="font-display font-extrabold text-2xl text-bosgroen-dk">{fmt.euro0(s.netto)}</div>
                <div className="text-xs text-grijs mb-2">netto per jaar, vóór belasting en financiering</div>
                <table className="w-full text-sm">
                  <tbody>
                    <tr><td>Huuropbrengst</td><td className="text-right">{fmt.euro0(s.bruto)}</td></tr>
                    <tr><td className="text-grijs text-xs" colSpan={2}>{s.nachten} nachten × {fmt.euro0(s.nachtprijs)}</td></tr>
                    <tr><td>Verhuurkosten</td><td className="text-right">− {fmt.euro0(s.commissie)}</td></tr>
                    <tr><td>Vaste lasten</td><td className="text-right">− {fmt.euro0(s.vasteLasten)}</td></tr>
                    {s.onderhoud > 0 && <tr><td>Onderhoud</td><td className="text-right">− {fmt.euro0(s.onderhoud)}</td></tr>}
                    <tr className="font-semibold"><td>Bruto rendement</td><td className="text-right">{fmt.pct(s.brutoPct)}</td></tr>
                    <tr className="font-semibold"><td>Netto rendement</td><td className="text-right">{fmt.pct(s.nettoPct)}</td></tr>
                  </tbody>
                </table>
              </div>
            ))}
          </div>

          {r.seizoen && r.seizoen.length === 12 && (
            <div className="card mb-6">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <span className="font-semibold">Seizoen: wanneer wordt er geboekt?</span>
                <span className={`text-xs rounded-full px-2 py-0.5 ${BRON_LABEL.data.kleur}`}>{BRON_LABEL.data.tekst}</span>
              </div>
              <p className="text-sm text-grijs mb-3">
                Deel van alle overnachtingen op bungalowparken in {inv.cbs?.regio} per maand ({inv.cbs?.jaar}, CBS). Eigen gebruik in de drukke maanden kost dus meer omzet dan in de rustige.
              </p>
              <div className="flex items-end gap-1 h-28" aria-label="Overnachtingen per maand">
                {r.seizoen.map((m) => {
                  const max = Math.max(...r.seizoen!.map((x) => x.aandeel));
                  return (
                    <div key={m.maand} className="flex-1 flex flex-col items-center justify-end h-full">
                      <span className="text-[10px] text-grijs">{Math.round(m.aandeel * 100)}%</span>
                      <div className="w-full rounded-t bg-bosgroen" style={{ height: `${Math.max(4, (m.aandeel / max) * 80)}%` }} />
                      <span className="text-[10px] text-grijs mt-1">{["jan","feb","mrt","apr","mei","jun","jul","aug","sep","okt","nov","dec"][m.maand - 1]}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <h2 className="font-display font-bold text-xl text-bosgroen-dk mb-2">Zo komen we aan deze getallen</h2>
          <div className="space-y-2 mb-8">
            {r.regels.map((g) => (
              <div key={g.label} className="card">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{g.label}</span>
                  <span className="flex items-center gap-2">
                    <span className={`text-xs rounded-full px-2 py-0.5 ${BRON_LABEL[g.bron].kleur}`}>{BRON_LABEL[g.bron].tekst}</span>
                    <span className="font-semibold">{g.waarde}</span>
                  </span>
                </div>
                <p className="text-sm text-inkt mt-1">{g.uitleg}</p>
              </div>
            ))}
          </div>
        </>
      )}

      <section className="text-sm text-inkt space-y-2 border-t border-zand pt-6">
        <h2 className="font-display font-bold text-lg text-bosgroen-dk">Belangrijk om te weten</h2>
        <p><b>Dit is een indicatie, geen taxatie of advies.</b> De Rendementscheck is een rekenvoorbeeld op basis van openbare advertentiegegevens en aannames. Het is geen taxatierapport, geen waardebepaling door een makelaar en geen financieel, fiscaal of juridisch advies. Neem geen beslissing over een aankoop, verkoop of financiering alleen op basis van deze uitkomst.</p>
        <p><b>Waar de data vandaan komt.</b> Huurprijzen zijn de vanaf-prijzen per nacht van huurwoningen die onze verhuurpartners op Mooihuus.nl aanbieden, op de dag van de berekening. Waardes zijn vraagprijzen van recreatiewoningen op Mooihuus.nl, tenzij je zelf een prijs invult. Vraagprijzen zijn geen verkoopprijzen.</p>
        <p><b>Officiële cijfers.</b> Waar beschikbaar gebruiken we cijfers van het CBS (StatLine, open data onder CC BY 4.0) over bungalowparken in de provincie: de bezetting van slaapplaatsen (voor het voorzichtige scenario), de verdeling over de maanden, de verblijfsduur, de herkomst van gasten en de groei van vraag en aanbod. Dat zijn gemiddelden over alle parken in de provincie, geen metingen van deze woning of dit park.</p>
        <p><b>Wat aannames zijn.</b> Het aantal verhuurde nachten in het gemiddelde en gunstige scenario (minstens {AANNAMES.nachtenMidden} en {AANNAMES.nachtenHoog} per jaar, of {AANNAMES.nachtenLaag} in het voorzichtige scenario als er geen CBS-cijfer is), de verhuurkosten ({Math.round(AANNAMES.commissieOrganisatie * 100)}% via een organisatie, {Math.round(AANNAMES.commissieZelf * 100)}% bij zelf verhuren), standaard vaste lasten ({fmt.euro0(AANNAMES.vasteLastenStandaard)} per jaar, als je niets invult) en onderhoud ({(AANNAMES.onderhoudPct * 100).toLocaleString("nl-NL")}% van de waarde per jaar) zijn aannames van Mooihuus, geen metingen van deze woning of dit park. Ze staan bij elk getal gemarkeerd.</p>
        <p><b>Wat er níet in zit.</b> Financieringslasten, belastingen (zoals inkomstenbelasting, box 3, btw of toeristenbelasting), aankoopkosten, waardeontwikkeling, leegstand door verbouwing en de regels van het park of de gemeente over verhuur en eigen gebruik. Controleer altijd bij het park en de gemeente of en hoe verhuur is toegestaan.</p>
        <p><b>Geen garantie.</b> Werkelijke opbrengsten kunnen sterk afwijken, naar boven en naar beneden. Aan de uitkomst kunnen geen rechten worden ontleend. {COMPANY.bv} ({COMPANY.handelsnaam}) is niet aansprakelijk voor beslissingen die op basis van deze indicatie worden genomen, behalve bij opzet of grove schuld.</p>
        <p className="text-xs text-grijs">Rendement Vakantiehuisje is een dienst van {COMPANY.handelsnaam}, een handelsnaam van {COMPANY.bv}, {COMPANY.adres}, {COMPANY.postcode}, KvK {COMPANY.kvk}. Op deze dienst is Nederlands recht van toepassing.</p>
      </section>
    </div>
  );
}
