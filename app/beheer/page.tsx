import Link from "next/link";
import { CategorieKnop } from "@/components/CategorieKnop";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  getUsers, getListings, getLeads, getPayments, getEmails, getUser, getListing, getEnquetes, getAllReviews, getAllIdeeen,
  partnerklikTotalen, getPartnerkliks, analyticsSamenvatting, getNieuwsbriefLeden, getSocialPosts, getKortingscodes,
} from "@/lib/db";
import { euro, euroCents } from "@/lib/money";
import { metricoolEnabled } from "@/lib/metricool";
import { ReviewModeratie } from "@/components/ReviewModeratie";
import { IdeeModeratie } from "@/components/IdeeModeratie";
import { NieuwsbriefVerstuur } from "@/components/NieuwsbriefVerstuur";
import { NieuwsbriefLeden } from "@/components/NieuwsbriefLeden";
import { FeedImportKnop } from "@/components/FeedImportKnop";
import { MakelaarFactuurKnop } from "@/components/MakelaarFactuurKnop";
import { BetalingStatusKnop } from "@/components/BetalingStatusKnop";
import { EboekhoudenPanel } from "@/components/EboekhoudenPanel";
import { eboekhoudenEnabled, aantalTeBoeken } from "@/lib/eboekhouden";
import { WoningVerwijderKnop } from "@/components/WoningVerwijderKnop";
import { SocialWachtrij } from "@/components/SocialWachtrij";
import { KortingscodeBeheer } from "@/components/KortingscodeBeheer";
import { GebruikerVerwijderKnop } from "@/components/GebruikerVerwijderKnop";

export const dynamic = "force-dynamic";

const TABS = [
  { key: "overzicht", label: "Overzicht" },
  { key: "statistieken", label: "Statistieken" },
  { key: "profielen", label: "Profielen" },
  { key: "advertenties", label: "Advertenties" },
  { key: "betalingen", label: "Betalingen" },
  { key: "social", label: "Social" },
  { key: "codes", label: "Codes" },
  { key: "leads", label: "Leads" },
  { key: "mailbox", label: "Mailbox" },
  { key: "enquetes", label: "Enquêtes" },
  { key: "reviews", label: "Beoordelingen" },
  { key: "ideeen", label: "Ideeënbus" },
  { key: "partners", label: "Partners" },
  { key: "nieuwsbrief", label: "Nieuwsbrief" },
];

export default async function Beheer({ searchParams }: { searchParams: { tab?: string; bron?: string; kantoor?: string; doel?: string; pstatus?: string; cat?: string } }) {
  const session = await getServerSession(authOptions);
  if ((session?.user as any)?.rol !== "beheerder") redirect("/inloggen");

  const tab = searchParams.tab && TABS.some((t) => t.key === searchParams.tab) ? searchParams.tab : "overzicht";
  const bronFilter = searchParams.bron || "";
  const kantoorFilter = searchParams.kantoor || "";
  const doelFilter = searchParams.doel || "";
  const users = getUsers();
  const listings = getListings();
  const leads = getLeads();
  const payments = getPayments();
  const emails = getEmails();
  const enquetes = getEnquetes();
  const reviews = getAllReviews();
  const ideeen = getAllIdeeen();
  const partnerTotalen = partnerklikTotalen();
  const partnerkliks = getPartnerkliks();
  const stats = analyticsSamenvatting();
  const maxDag = Math.max(1, ...stats.perDag.map((d) => d.weergaven));
  const nieuwsbrief = getNieuwsbriefLeden();
  const gemRating = enquetes.length ? enquetes.reduce((s, e) => s + e.rating, 0) / enquetes.length : 0;
  const metAanbev = enquetes.filter((e) => e.aanbeveling != null);
  const gemAanbev = metAanbev.length ? metAanbev.reduce((s, e) => s + (e.aanbeveling ?? 0), 0) / metAanbev.length : 0;
  const omzet = payments.filter((p) => p.status === "paid").reduce((s, p) => s + p.bedrag, 0);

  return (
    <div>
      <h1 className="font-display font-extrabold text-3xl text-bosgroen-dk">Beheer · CRM</h1>
      <p className="text-grijs mb-4">Het kloppend hart: profielen, advertenties, betalingen, leads en verzonden e-mails.</p>

      <div className="flex gap-1.5 flex-wrap mb-6">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/beheer?tab=${t.key}`}
            className={`font-display font-semibold text-sm rounded-full px-3.5 py-1.5 ${
              tab === t.key ? "bg-bosgroen text-white" : "bg-white border border-lijn text-bosgroen-dk hover:bg-zand"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {tab === "statistieken" && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            <Stat n={String(stats.vandaagBezoekers)} l="Bezoekers vandaag" />
            <Stat n={String(stats.weekBezoekers)} l="Bezoekers (7 dagen)" />
            <Stat n={String(stats.totaalBezoekers)} l="Bezoekers totaal" />
            <Stat n={stats.gemSessieMin ? stats.gemSessieMin + " min" : "—"} l="Gem. sessieduur" />
            <Stat n={String(stats.vandaagWeergaven)} l="Weergaven vandaag" />
            <Stat n={String(stats.weekWeergaven)} l="Weergaven (7 dagen)" />
            <Stat n={String(stats.totaalWeergaven)} l="Weergaven totaal" />
            <Stat n={`${stats.apparaat.mobiel}/${stats.apparaat.desktop}`} l="Mobiel / desktop" />
          </div>

          <div className="card mb-4">
            <div className="font-display font-bold mb-3">Bezoek per dag (laatste 14 dagen)</div>
            <div className="flex items-end gap-1.5 h-32">
              {stats.perDag.map((d) => (
                <div key={d.dag} className="flex-1 flex flex-col items-center justify-end h-full" title={`${d.dag}: ${d.weergaven} weergaven, ${d.bezoekers} bezoekers`}>
                  <div className="w-full bg-bosgroen rounded-t" style={{ height: `${Math.max(3, (d.weergaven / maxDag) * 100)}%` }} />
                  <div className="text-[0.6rem] text-grijs mt-1">{d.dag.slice(8)}</div>
                </div>
              ))}
            </div>
            <div className="text-xs text-grijs mt-2">Groene balk = paginaweergaven per dag. Beweeg eroverheen voor de aantallen.</div>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <div className="card">
              <div className="font-display font-bold mb-2">Populairste pagina's</div>
              {stats.topPaginas.length === 0 ? <div className="text-sm text-grijs">Nog geen data.</div> : (
                <ul className="text-sm space-y-1">
                  {stats.topPaginas.map((p) => (
                    <li key={p.path} className="flex justify-between gap-2"><span className="truncate text-grijs">{p.path}</span><span className="font-semibold">{p.aantal}</span></li>
                  ))}
                </ul>
              )}
            </div>
            <div className="card">
              <div className="font-display font-bold mb-2">Waar komen ze vandaan</div>
              {stats.herkomst.length === 0 ? <div className="text-sm text-grijs">Nog geen data.</div> : (
                <ul className="text-sm space-y-1">
                  {stats.herkomst.map((h) => (
                    <li key={h.ref} className="flex justify-between gap-2"><span className="truncate text-grijs">{h.ref === "direct" ? "Direct / bookmark" : h.ref}</span><span className="font-semibold">{h.aantal}</span></li>
                  ))}
                </ul>
              )}
            </div>
            <div className="card">
              <div className="font-display font-bold mb-2">Apparaat</div>
              <ul className="text-sm space-y-1">
                <li className="flex justify-between"><span className="text-grijs">📱 Mobiel</span><span className="font-semibold">{stats.apparaat.mobiel}</span></li>
                <li className="flex justify-between"><span className="text-grijs">💻 Desktop</span><span className="font-semibold">{stats.apparaat.desktop}</span></li>
                <li className="flex justify-between"><span className="text-grijs">📲 Tablet</span><span className="font-semibold">{stats.apparaat.tablet}</span></li>
              </ul>
            </div>
          </div>
          <p className="text-xs text-grijs mt-3">
            Eigen, privacyvriendelijke meting — zonder cookies en zonder externe partij. Eigen verkeer (beheer &amp; dashboard) telt niet mee. &ldquo;Waar&rdquo; is de herkomstbron; exacte locatie/land meten we niet.
          </p>
        </>
      )}

      {tab === "overzicht" && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            <Stat n={String(users.length)} l="Profielen" />
            <Stat n={String(listings.length)} l="Advertenties" />
            <Stat n={String(listings.filter((l) => l.status === "live").length)} l="Waarvan live" />
            <Stat n={String(listings.filter((l) => l.status === "live" && l.categorie !== "woonhuis").length)} l="Live op Mooihuus" />
            <Stat n={String(listings.filter((l) => l.status === "live" && l.categorie === "woonhuis").length)} l="Live op Woonhuus" />
            <Stat n={euro(omzet)} l="Omzet (betaald)" />
            <Stat n={String(leads.length)} l="Leads" />
            <Stat n={String(payments.filter((p) => p.status === "paid").length)} l="Betalingen" />
            <Stat n={String(emails.length)} l="Verzonden mails" />
            <Stat n={gemRating ? gemRating.toFixed(1) + " ★" : "—"} l="Gem. beoordeling" />
            <Stat n="17" l="Huusmeesters" />
          </div>
          <div className="card">
            <div className="font-display font-bold mb-2">Laatste activiteit</div>
            <ul className="text-sm text-grijs space-y-1">
              {payments.slice(-3).reverse().map((p) => (
                <li key={p.id}>💶 Betaling {p.factuurnummer} — {euroCents(p.bedrag)} ({p.status})</li>
              ))}
              {leads.slice(0, 3).map((l) => (
                <li key={l.id}>📩 Lead van {l.naam} op “{l.bron === "mantelzorg" ? "Mantelzorg" : (getListing(l.listingId)?.titel ?? "?")}”</li>
              ))}
            </ul>
          </div>
        </>
      )}

      {tab === "profielen" && (
        <Table head={["Naam / bedrijf", "E-mail", "Type", "Objecten", "Facturatie", "Acties"]}>
          {users.map((u) => (
            <tr key={u.id} className="border-t border-lijn">
              <Td>{u.type === "zakelijk" && u.bedrijfsnaam ? <span><strong>{u.bedrijfsnaam}</strong><br /><span className="text-grijs text-xs">{u.naam}{u.kvk ? ` · KvK ${u.kvk}` : ""}{u.btw ? ` · btw ${u.btw}` : ""}</span></span> : u.naam}</Td>
              <Td>{u.email}</Td>
              <Td>{u.type === "zakelijk" ? <span className="pill">Zakelijk</span> : "Particulier"}</Td>
              <Td>{listings.filter((l) => l.ownerId === u.id).length}</Td>
              <Td>{u.type === "zakelijk" ? <MakelaarFactuurKnop ownerId={u.id} /> : <span className="text-grijs text-xs">—</span>}</Td>
              <Td>{u.id === "u-admin" || u.id === "u-luyten" ? <span className="text-grijs text-xs">—</span> : <GebruikerVerwijderKnop id={u.id} naam={u.naam} />}</Td>
            </tr>
          ))}
        </Table>
      )}

      {tab === "advertenties" && (() => {
        const bronCount = listings.reduce((acc: Record<string, number>, l) => {
          const b = l.source || "eigen"; acc[b] = (acc[b] || 0) + 1; return acc;
        }, {} as Record<string, number>);
        const feedBronnen = ["kolibri", "realworks"];
        const kantoorId = (l: any): string => l.realtorId || (l.source && feedBronnen.includes(l.source) && l.externalId ? String(l.externalId).split("-")[0] : "");
        const kantoren: Record<string, { naam: string; n: number }> = {};
        for (const l of listings) {
          if (l.source !== "kolibri") continue;
          const id = kantoorId(l) || "?";
          const naam = (l as any).makelaar || (id !== "?" ? "Kantoor " + id : "Onbekend kantoor");
          kantoren[id] = { naam, n: (kantoren[id]?.n || 0) + 1 };
        }
        const catFilter = searchParams.cat === "woonhuis" || searchParams.cat === "recreatie" ? searchParams.cat : "";
        const catVan = (l: any): "recreatie" | "woonhuis" => (l.categorie === "woonhuis" ? "woonhuis" : "recreatie");
        const href = (ov: { bron?: string; kantoor?: string; doel?: string; cat?: string } = {}): string => {
          const b = ov.bron !== undefined ? ov.bron : bronFilter;
          const k = ov.kantoor !== undefined ? ov.kantoor : kantoorFilter;
          const d = ov.doel !== undefined ? ov.doel : doelFilter;
          const c = ov.cat !== undefined ? ov.cat : catFilter;
          const p = new URLSearchParams({ tab: "advertenties" });
          if (b) p.set("bron", b);
          if (k) p.set("kantoor", k);
          if (d) p.set("doel", d);
          if (c) p.set("cat", c);
          return "/beheer?" + p.toString();
        };
        const woonhuisN = listings.filter((l) => catVan(l) === "woonhuis").length;
        const naBronKantoor = listings.filter((l) =>
          (!bronFilter || (l.source || "eigen") === bronFilter) &&
          (!kantoorFilter || kantoorId(l) === kantoorFilter) &&
          (!catFilter || catVan(l) === catFilter)
        );
        const koopN = naBronKantoor.filter((l) => l.doel !== "huur").length;
        const huurN = naBronKantoor.filter((l) => l.doel === "huur").length;
        const zichtbaar = naBronKantoor.filter((l) => !doelFilter || (doelFilter === "huur" ? l.doel === "huur" : l.doel !== "huur"));
        const pill = (actief: boolean): string => actief ? "pill bg-bosgroen text-white" : "pill";
        return (
          <>
            <div className="card mb-4">
              <div className="font-display font-bold mb-2">Aanbod per bron</div>
              <div className="flex gap-2 flex-wrap mb-3">
                <Link href={href({ bron: "", kantoor: "" })} className={pill(!bronFilter && !kantoorFilter)}>Alle: <strong className="ml-1">{listings.length}</strong></Link>
                {Object.entries(bronCount).sort((a, b) => (b[1] as number) - (a[1] as number)).map(([bron, n]) => (
                  <Link key={bron} href={href({ bron, kantoor: "" })} className={pill(bronFilter === bron && !kantoorFilter)}>{bronLabel(bron)}: <strong className="ml-1">{n as number}</strong></Link>
                ))}
              </div>
              <div className="flex gap-2 flex-wrap mb-3 items-center">
                <span className="text-sm text-grijs mr-1">Etalage:</span>
                <Link href={href({ cat: "" })} className={pill(!catFilter)}>Beide</Link>
                <Link href={href({ cat: "recreatie" })} className={pill(catFilter === "recreatie")}>Mooihuus (recreatie): <strong className="ml-1">{listings.length - woonhuisN}</strong></Link>
                <Link href={href({ cat: "woonhuis" })} className={pill(catFilter === "woonhuis")}>Woonhuus (woonhuizen): <strong className="ml-1">{woonhuisN}</strong></Link>
              </div>
              <div className="flex gap-2 flex-wrap mb-3 items-center">
                <span className="text-sm text-grijs mr-1">Type:</span>
                <Link href={href({ doel: "" })} className={pill(!doelFilter)}>Alle</Link>
                <Link href={href({ doel: "koop" })} className={pill(doelFilter === "koop")}>Te koop: <strong className="ml-1">{koopN}</strong></Link>
                <Link href={href({ doel: "huur" })} className={pill(doelFilter === "huur")}>Te huur: <strong className="ml-1">{huurN}</strong></Link>
              </div>
              {Object.keys(kantoren).length > 0 && (
                <div className="border-t border-lijn pt-3 mb-3">
                  <div className="text-sm text-grijs mb-2">Kolibri per makelaarskantoor:</div>
                  <div className="flex gap-2 flex-wrap">
                    {Object.entries(kantoren).sort((a, b) => b[1].n - a[1].n).map(([id, k]) => (
                      <Link key={id} href={href({ bron: "kolibri", kantoor: id })} className={pill(kantoorFilter === id)}>{k.naam}: <strong className="ml-1">{k.n}</strong></Link>
                    ))}
                  </div>
                </div>
              )}
              <div className="border-t border-lijn pt-3">
                <div className="text-sm text-grijs mb-2">Feed-koppelingen (handmatig synchroniseren zodra geconfigureerd):</div>
                <div className="flex gap-3 flex-wrap">
                  <FeedImportKnop bron="kolibri" label="Kolibri" />
                  <FeedImportKnop bron="realworks" label="Realworks" />
                </div>
              </div>
            </div>
            <div className="text-sm text-grijs mb-2">{zichtbaar.length} {zichtbaar.length === 1 ? "woning" : "woningen"}{bronFilter ? " · bron " + bronLabel(bronFilter) : ""}{kantoorFilter ? " · " + (kantoren[kantoorFilter]?.naam || "kantoor") : ""}{doelFilter ? " · " + (doelFilter === "huur" ? "te huur" : "te koop") : ""}</div>
            <Table head={["Titel", "Etalage", "Bron", "Makelaar / kantoor", "Doel", "Status", "Prijs", ""]}>
              {zichtbaar.map((l) => (
                <tr key={l.id} className="border-t border-lijn">
                  <Td>{l.titel}</Td>
                  <Td><CategorieKnop id={l.id} categorie={catVan(l)} handmatig={!!l.categorieHandmatig} /></Td>
                  <Td><span className="pill">{bronLabel(l.source)}</span></Td>
                  <Td>{(l as any).makelaar || getUser(l.ownerId)?.naam || "—"}</Td>
                  <Td>{l.doel === "huur" ? "Te huur" : "Te koop"}</Td>
                  <Td>{statusLabel(l.status)}</Td>
                  <Td>{euro(l.prijs)}</Td>
                  <Td>{l.source === "eigen" ? <WoningVerwijderKnop id={l.id} /> : <span className="text-grijs text-xs" title="Feed-woningen verdwijnen weer bij de volgende synchronisatie — verwijderen heeft hier geen zin.">—</span>}</Td>
                </tr>
              ))}
            </Table>
          </>
        );
      })()}

      {tab === "betalingen" && (() => {
        const pstatus = searchParams.pstatus === "paid" || searchParams.pstatus === "open" ? searchParams.pstatus : "alle";
        const alle = payments.slice().reverse();
        const betaaldLijst = alle.filter((p) => p.status === "paid");
        const openLijst = alle.filter((p) => p.status === "open");
        const zichtbaar = pstatus === "paid" ? betaaldLijst : pstatus === "open" ? openLijst : alle;
        const somBetaald = betaaldLijst.reduce((sum, p) => sum + p.bedrag, 0);
        const chip = (active: boolean) => `rounded-full px-3 py-1 text-sm ${active ? "bg-bosgroen text-white" : "bg-white border border-lijn text-bosgroen-dk hover:bg-zand"}`;
        const soortLabel = (so?: string) =>
          so === "makelaar-factuur" ? "Makelaar" : so === "verlenging" ? "Verlenging" : so === "opvaller" ? "Opvaller" : "Advertentie";
        return (
          <div>
            <EboekhoudenPanel actief={eboekhoudenEnabled()} auto={process.env.EBOEKHOUDEN_AUTO === "1"} nogTeBoeken={aantalTeBoeken()} />
            <div className="flex flex-wrap gap-2 mb-3">
              <Link href="/beheer?tab=betalingen&pstatus=paid" className={chip(pstatus === "paid")}>Betaald: <strong className="ml-1">{betaaldLijst.length}</strong></Link>
              <Link href="/beheer?tab=betalingen&pstatus=open" className={chip(pstatus === "open")}>Open: <strong className="ml-1">{openLijst.length}</strong></Link>
              <Link href="/beheer?tab=betalingen" className={chip(pstatus === "alle")}>Alle: <strong className="ml-1">{alle.length}</strong></Link>
            </div>
            <div className="text-sm text-grijs mb-2">Totaal betaald: <strong className="text-bosgroen-dk">{euroCents(somBetaald)}</strong> · {zichtbaar.length} {zichtbaar.length === 1 ? "factuur" : "facturen"} getoond</div>
            <Table head={["Factuur", "Betaler", "Soort", "Bedrag", "Betaald op", "Methode", "Status", "Boekhouding"]}>
              {zichtbaar.length === 0 ? (
                <tr><Td>—</Td><Td> </Td><Td> </Td><Td> </Td><Td> </Td><Td> </Td><Td> </Td><Td> </Td></tr>
              ) : zichtbaar.map((p) => {
                const u = getUser(p.userId);
                return (
                  <tr key={p.id} className="border-t border-lijn">
                    <Td><Link href={`/factuur/${p.id}`} className="text-bosgroen underline hover:text-bosgroen-dk">{p.factuurnummer}</Link></Td>
                    <Td>{u ? <span>{u.bedrijfsnaam || u.naam}<br /><span className="text-grijs text-xs">{u.email}</span></span> : "—"}</Td>
                    <Td>{soortLabel(p.soort)}</Td>
                    <Td>{euroCents(p.bedrag)}</Td>
                    <Td>{p.betaaldOp ? new Date(p.betaaldOp).toLocaleDateString("nl-NL") : "—"}</Td>
                    <Td>{p.methode}</Td>
                    <Td><BetalingStatusKnop paymentId={p.id} status={p.status} /></Td>
                    <Td>{p.geboektInEboekhouden ? <span className="text-bosgroen font-semibold">✓ geboekt</span> : p.status === "paid" ? <span className="text-grijs">nog niet</span> : "—"}</Td>
                  </tr>
                );
              })}
            </Table>
          </div>
        );
      })()}

      {tab === "social" && (
        <SocialWachtrij
          metricool={metricoolEnabled()}
          direct={(process.env.SOCIAL_KANAAL || "").toLowerCase() === "instagram"}
          posts={getSocialPosts().map((s) => ({
            id: s.id,
            titel: s.onderwerp ?? getListing(s.listingId)?.titel ?? "—",
            status: s.status,
            prioriteit: s.prioriteit,
            bron: s.bron,
            tekst: s.tekst,
            ingeplandVoor: s.ingeplandVoor,
            notitie: s.notitie,
            fotoUrl: s.fotoUrl,
            fotoKeuze: (getListing(s.listingId)?.fotos || [])
              .filter((u) => /\.jpe?g(\?|$)/i.test(u))
              .map((u) => (u.startsWith("/") ? (process.env.NEXTAUTH_URL || "https://www.mooihuus.nl").replace(/\/$/, "") + u : u))
              .slice(0, 12),
            aangemaakt: s.aangemaakt,
          }))
          .sort((a, b) => {
            const open = (x: { status: string }) => (x.status === "concept" || x.status === "goedgekeurd" ? 0 : 1);
            const da = String(a.ingeplandVoor || a.aangemaakt), db = String(b.ingeplandVoor || b.aangemaakt);
            return open(a) - open(b) || (open(a) === 0 ? da.localeCompare(db) : db.localeCompare(da));
          })}
        />
      )}

      {tab === "codes" && (
        <KortingscodeBeheer
          codes={getKortingscodes()
            .slice()
            .sort((a, b) => String(b.aangemaakt).localeCompare(String(a.aangemaakt)))
            .map((c) => ({
              id: c.id,
              code: c.code,
              type: c.type,
              waarde: c.waarde,
              doel: c.doel,
              vervalt: c.vervalt,
              maxGebruik: c.maxGebruik,
              aantalGebruikt: c.aantalGebruikt,
              actief: c.actief,
              notitie: c.notitie,
              aangemaakt: c.aangemaakt,
            }))}
        />
      )}

      {tab === "leads" && (
        <Table head={["Van", "E-mail", "Woning", "Bericht", "Datum"]}>
          {leads.map((l) => (
            <tr key={l.id} className="border-t border-lijn">
              <Td>{l.naam}</Td>
              <Td>{l.email}</Td>
              <Td>{l.bron === "mantelzorg" ? "Mantelzorg" : (getListing(l.listingId)?.titel ?? "—")}</Td>
              <Td>{l.bericht}</Td>
              <Td>{l.datum}</Td>
            </tr>
          ))}
        </Table>
      )}

      {tab === "mailbox" && (
        <div className="space-y-2">
          {emails.length === 0 ? (
            <div className="card text-grijs text-sm">Nog geen e-mails verzonden.</div>
          ) : emails.map((e) => (
            <Link key={e.id} href={`/beheer/mail/${e.id}`} className="card flex gap-3 items-center hover:shadow-md transition-shadow">
              <div className="text-2xl">{e.soort === "betalingsbewijs" ? "🧾" : e.soort === "lead" ? "📩" : "👋"}</div>
              <div className="flex-1">
                <div className="font-semibold text-sm">{e.onderwerp}</div>
                <div className="text-xs text-grijs">aan {e.aan} · {new Date(e.datum).toLocaleString("nl-NL")} · via {e.verzondenVia === "smtp" ? "SMTP" : "preview"}</div>
              </div>
              <span className="text-bosgroen text-sm font-semibold">Bekijk →</span>
            </Link>
          ))}
        </div>
      )}

      {tab === "enquetes" && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-4">
            <Stat n={gemRating ? gemRating.toFixed(1) + " / 5" : "—"} l="Gem. beoordeling" />
            <Stat n={String(enquetes.length)} l="Reacties" />
            <Stat n={metAanbev.length ? gemAanbev.toFixed(1) + " / 10" : "—"} l="Gem. aanbeveling" />
          </div>
          <div className="space-y-2">
            {enquetes.length === 0 ? (
              <div className="card text-grijs text-sm">Nog geen enquêtes ingevuld.</div>
            ) : enquetes.map((e) => (
              <div key={e.id} className="card">
                <div className="text-oranje text-lg leading-none">
                  {"★".repeat(e.rating)}<span className="text-lijn">{"★".repeat(5 - e.rating)}</span>
                </div>
                {e.opmerking && <div className="text-sm mt-1.5">&ldquo;{e.opmerking}&rdquo;</div>}
                <div className="text-xs text-grijs mt-1">
                  {new Date(e.datum).toLocaleString("nl-NL")}
                  {e.aanbeveling != null ? ` · aanbeveling ${e.aanbeveling}/10` : ""}
                  {e.listingId ? ` · ${getListing(e.listingId)?.titel ?? "woning"}` : ""}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {tab === "reviews" && (
        <div className="space-y-2">
          {reviews.length === 0 ? (
            <div className="card text-grijs text-sm">Nog geen beoordelingen ontvangen.</div>
          ) : reviews.map((r) => (
            <div key={r.id} className={`card ${r.goedgekeurd ? "" : "opacity-70 border-dashed"}`}>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="font-semibold text-sm">
                  {r.naam}{r.plaats ? <span className="text-grijs font-normal"> · {r.plaats}</span> : ""}
                  {!r.goedgekeurd && <span className="ml-2 text-xs text-oranje-dk font-semibold">(verborgen)</span>}
                </div>
                <div className="text-oranje text-sm">{"★".repeat(r.rating)}<span className="text-lijn">{"★".repeat(5 - r.rating)}</span></div>
              </div>
              {r.tekst && <div className="text-sm mt-1.5">&ldquo;{r.tekst}&rdquo;</div>}
              <div className="flex items-center justify-between gap-2 mt-2 flex-wrap">
                <div className="text-xs text-grijs">{new Date(r.datum).toLocaleString("nl-NL")}</div>
                <ReviewModeratie id={r.id} goedgekeurd={r.goedgekeurd} />
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "ideeen" && (
        <div className="space-y-2">
          {ideeen.length === 0 ? (
            <div className="card text-grijs text-sm">Nog geen inzendingen ontvangen.</div>
          ) : ideeen.map((x) => (
            <div key={x.id} className={`card ${x.behandeld ? "opacity-70 border-dashed" : ""}`}>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="font-semibold text-sm">
                  {x.categorie === "opmerking" ? "💬 Op-/aanmerking" : "💡 Idee"}
                  {x.naam ? <span className="text-grijs font-normal"> · {x.naam}</span> : <span className="text-grijs font-normal"> · anoniem</span>}
                  {x.behandeld && <span className="ml-2 text-xs text-bosgroen font-semibold">(afgehandeld)</span>}
                </div>
                {x.email ? <a href={`mailto:${x.email}`} className="text-xs text-bosgroen-dk hover:underline">{x.email}</a> : null}
              </div>
              <div className="text-sm mt-1.5">&ldquo;{x.tekst}&rdquo;</div>
              <div className="flex items-center justify-between gap-2 mt-2 flex-wrap">
                <div className="text-xs text-grijs">{new Date(x.datum).toLocaleString("nl-NL")}</div>
                <IdeeModeratie id={x.id} behandeld={x.behandeld} />
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "partners" && (
        <>
          <p className="text-grijs text-sm mb-4">
            Doorkliks vanaf de Huusmeesters-pagina naar de partnerwebsites. Elke keer dat iemand op &ldquo;Bekijk partner&rdquo; klikt, tellen we dat hier.
          </p>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-4">
            <Stat n={String(partnerkliks.length)} l="Doorkliks totaal" />
            <Stat n={String(partnerTotalen.length)} l="Partners aangeklikt" />
          </div>
          {partnerTotalen.length === 0 ? (
            <div className="card text-grijs text-sm">Nog geen doorkliks geregistreerd.</div>
          ) : (
            <Table head={["Partner", "Doorkliks", "Laatste klik"]}>
              {partnerTotalen.map((p) => (
                <tr key={p.partner} className="border-t border-lijn">
                  <Td>{p.partner}</Td>
                  <Td><span className="font-display font-bold text-bosgroen-dk">{p.aantal}</span></Td>
                  <Td>{p.laatste ? new Date(p.laatste).toLocaleString("nl-NL") : "—"}</Td>
                </tr>
              ))}
            </Table>
          )}
        </>
      )}

      {tab === "nieuwsbrief" && (
        <>
          <div className="grid grid-cols-2 gap-3 mb-4">
            <Stat n={String(nieuwsbrief.length)} l="Inschrijvingen" />
          </div>
          <div className="card mb-4">
            <div className="font-display font-bold mb-1">Blog versturen naar inschrijvers</div>
            <p className="text-sm text-grijs mb-3">Stuurt het nieuwste blogartikel als nieuwsbrief. Nieuwe artikelen gaan ook automatisch de deur uit; met de knop kun je het handmatig doen.</p>
            <NieuwsbriefVerstuur aantal={nieuwsbrief.length} />
          </div>
          {nieuwsbrief.length === 0 ? (
            <div className="card text-grijs text-sm">Nog geen inschrijvingen.</div>
          ) : (
            <div className="card">
              <div className="font-display font-bold mb-2">Inschrijvers</div>
              <p className="text-sm text-grijs mb-3">Nieuwe aanmeldingen bevestigen eerst via e-mail (dubbele opt-in), dus bots komen er niet meer in. Verdachte of ongewenste adressen kun je hieronder verwijderen.</p>
              <NieuwsbriefLeden leden={nieuwsbrief} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

function bronLabel(s?: string) {
  const m: Record<string, string> = { luyten: "Luyten", eigen: "Eigen", kolibri: "Kolibri", realworks: "Realworks" };
  return m[s || "eigen"] || s || "—";
}

function statusLabel(s: string) {
  if (s === "live") return <span className="text-bosgroen font-semibold">Live</span>;
  if (s === "wacht_op_betaling") return <span className="text-oranje-dk">Wacht op betaling</span>;
  return <span className="text-grijs">Concept</span>;
}

function Stat({ n, l }: { n: string; l: string }) {
  return (
    <div className="card">
      <div className="font-display font-extrabold text-2xl text-bosgroen-dk leading-none">{n}</div>
      <div className="text-sm text-grijs mt-1">{l}</div>
    </div>
  );
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="card p-0 overflow-x-auto">
      <table className="w-full text-sm min-w-[620px]">
        <thead>
          <tr className="bg-bosgroen text-white text-left">
            {head.map((h) => <th key={h} className="px-3.5 py-2.5 font-display font-semibold text-[0.84rem]">{h}</th>)}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
function Td({ children }: { children: React.ReactNode }) {
  return <td className="px-3.5 py-2.5 align-top">{children}</td>;
}
