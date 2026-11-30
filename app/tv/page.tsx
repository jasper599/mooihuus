import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { berekenTvStats, TV_DOELEN } from "@/lib/tvStats";
import { tvTokenGeldig } from "@/lib/tvToken";
import { euro } from "@/lib/money";
import { TvKlok } from "@/components/TvKlok";
import { instagramVolgers } from "@/lib/instagramStats";
import { kaartPunten, NL_PROVINCIES, NL_VIEWBOX } from "@/lib/tvKaart";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Controlecentrum",
  robots: { index: false, follow: false },
};

// ------------------------------------------------------------------
// Tv-dashboard voor het kantoorscherm (Gunningweg, Nunspeet).
// Schermvullend, zonder menu, schaalt mee met elke schermgrootte (vw),
// geen knoppen en geen persoonsgegevens. Toegang: ingelogde beheerder,
// of de kijk-link /tv?k=<TV_DASHBOARD_TOKEN> voor de laptop aan de tv.
// ------------------------------------------------------------------

function pct(n: number, d: number) {
  return Math.max(0, Math.min(100, d > 0 ? (n / d) * 100 : 0));
}

function geleden(iso: string): string {
  const x = Date.parse(iso);
  if (!isFinite(x)) return "";
  const min = Math.round((Date.now() - x) / 60000);
  if (min < 1) return "zojuist";
  if (min < 60) return `${min} min`;
  const u = Math.round(min / 60);
  if (u < 24) return `${u} uur`;
  const d = Math.round(u / 24);
  return d === 1 ? "gisteren" : `${d} dagen`;
}

function Ring({ waarde, doel }: { waarde: number; doel: number }) {
  const p = pct(waarde, doel);
  const r = 42;
  const omtrek = 2 * Math.PI * r;
  const gehaald = waarde >= doel;
  return (
    <svg viewBox="0 0 100 100" className="tv-ring" aria-hidden>
      <circle cx="50" cy="50" r={r} fill="none" stroke="#2D6646" strokeWidth="8" />
      <circle
        cx="50" cy="50" r={r} fill="none"
        stroke={gehaald ? "#E8823B" : "#7CAE86"}
        strokeWidth="8" strokeLinecap="butt"
        strokeDasharray={`${(p / 100) * omtrek} ${omtrek}`}
        transform="rotate(-90 50 50)"
      />
      <text x="50" y="47" textAnchor="middle" className="tv-ring-n">{waarde}</text>
      <text x="50" y="64" textAnchor="middle" className="tv-ring-d">van {doel}</text>
    </svg>
  );
}


// Rustige lijngrafiek (SVG), zonder gloed. Schaalt mee met de kaart.
function Lijn({ punten, kleur, labels }: { punten: number[]; kleur: string; labels: string[] }) {
  if (punten.length < 2) return <div className="tv-leeg">Grafiek vult zich vanzelf zodra er een paar dagen gemeten is.</div>;
  const W = 300, H = 100;
  const min = Math.min(...punten), max = Math.max(...punten);
  const span = max - min || 1;
  const xy = punten.map((v, i) => [(i / (punten.length - 1)) * W, H - 8 - ((v - min) / span) * (H - 20)]);
  const lijn = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <div className="tv-lijn">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <path d={`${lijn} L${W},${H} L0,${H} Z`} fill={kleur} opacity="0.08" />
        <path d={lijn} fill="none" stroke={kleur} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="tv-as"><span>{labels[0]}</span><span>{labels[1]}</span></div>
    </div>
  );
}

// Kaart van Nederland met een stip per live woning (provinciegrenzen: SVG Maps, CC BY 4.0).
function NlKaart({ punten }: { punten: { x: number; y: number; soort: string }[] }) {
  return (
    <svg viewBox={`0 0 ${NL_VIEWBOX.w} ${NL_VIEWBOX.h}`} className="tv-kaart" preserveAspectRatio="xMidYMid meet" aria-hidden>
      {NL_PROVINCIES.map((p) => (
        <path key={p.id} d={p.path} fill="#30704C" stroke="#22573B" strokeWidth="2.2" strokeLinejoin="round" />
      ))}
      {punten.map((pt, i) => (
        <circle key={i} cx={pt.x} cy={pt.y} r={pt.soort === "woonhuis" ? 4.5 : 3.6}
          fill={pt.soort === "woonhuis" ? "#E8823B" : "#C9E0CE"} opacity={0.85} />
      ))}
    </svg>
  );
}

function Staven({ data, max, nuLaatste = true }: { data: { label: string; waarden: { v: number; c: string }[] }[]; max: number; nuLaatste?: boolean }) {
  return (
    <div className="tv-chart">
      {data.map((d, i) => (
        <div className="tv-col" key={i}>
          <div className="tv-staven">
            {d.waarden.map((w, j) => (
              <div key={j} className="tv-staaf" style={{ height: `${pct(w.v, max)}%`, background: w.c, width: d.waarden.length > 1 ? "40%" : "70%" }} />
            ))}
          </div>
          <div className={`tv-dag${nuLaatste && i === data.length - 1 ? " nu" : ""}`}>{d.label}</div>
        </div>
      ))}
    </div>
  );
}

export default async function TvDashboard({ searchParams }: { searchParams: { k?: string } }) {
  const session = await getServerSession(authOptions);
  const beheerder = (session?.user as any)?.rol === "beheerder";
  if (!beheerder && !tvTokenGeldig(searchParams?.k)) notFound();

  const [s, ig] = [berekenTvStats(), await instagramVolgers()];
  const punten = kaartPunten();
  const b = s.basis;
  const maxDag = Math.max(1, ...s.dagen.map((d) => Math.max(d.woningen, d.leads)));
  const maxUur = Math.max(1, ...s.perUur.map((u) => u.bezoekers));
  const perUur24 = Array.from({ length: 24 }, (_, u) => ({ label: u % 3 === 0 ? String(u) : "", waarden: [{ v: s.perUur[u]?.bezoekers ?? 0, c: u >= s.perUur.length ? "transparent" : u === s.perUur.length - 1 ? "#FBF8F1" : "#7CAE86" }] }));
  const kortDatum = (iso: string) => new Date(iso).toLocaleDateString("nl-NL", { day: "numeric", month: "short" });
  const maxBron = Math.max(1, ...b.woningen.perBron.map((x) => x.aantal));
  const verschilWeek = s.nieuwWeek - s.nieuwVorigeWeek;
  const jaar = new Date().getFullYear();
  const dagVanJaar = Math.ceil((Date.now() - new Date(jaar, 0, 1).getTime()) / 86400000);
  const omzetSchema = (TV_DOELEN.omzetPerJaar * dagVanJaar) / 365;

  const css = `
  html,body{overflow:hidden!important;background:#1A4430!important;}
  .tv{position:fixed;inset:0;z-index:2147483000;overflow:hidden;background:#1A4430;color:#FBF8F1;font-family:Inter,ui-sans-serif,system-ui,sans-serif;cursor:none;}
  .tv *{box-sizing:border-box;}
  #tv-root{position:absolute;inset:0;padding:2.2vw 2.6vw;display:grid;grid-template-rows:auto auto 1fr auto;gap:1.2vw;}
  .tv-head{display:flex;justify-content:space-between;align-items:flex-end;padding-bottom:1vw;border-bottom:1px solid #2D6646;}
  .tv-brand{display:flex;align-items:baseline;gap:1vw;}
  .tv-kop{font-family:Poppins,Inter,sans-serif;font-size:1.9vw;font-weight:700;color:#fff;letter-spacing:-.02vw;}
  .tv-kop span{font-weight:400;color:#B5D0BC;margin-left:.6vw;}
  .tv-dot{display:none;}
  .tv-klok{text-align:right;line-height:1.05;}
  .tv-tijd{font-family:Poppins,Inter,sans-serif;font-size:2.8vw;font-weight:600;font-variant-numeric:tabular-nums;color:#fff;}
  .tv-datum{font-size:.95vw;color:#B5D0BC;margin-top:.3vw;}
  .tv-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:1.2vw;}
  .tv-grid2{display:grid;grid-template-columns:1.35fr 1fr 1.15fr;gap:1.2vw;min-height:0;}
  .tv-card{background:#22573B;border:1px solid #2D6646;border-radius:.8vw;padding:1.3vw 1.5vw;position:relative;overflow:hidden;min-height:0;}
  .tv-k{font-size:.9vw;color:#B5D0BC;margin-bottom:.6vw;}
  .tv-big{font-family:Poppins,Inter,sans-serif;font-size:3.9vw;font-weight:700;line-height:1;font-variant-numeric:tabular-nums;color:#fff;letter-spacing:-.05vw;}
  .tv-sub{margin-top:.6vw;font-size:.9vw;color:#B5D0BC;}
  .tv-bar{height:.4vw;border-radius:.2vw;background:#2D6646;overflow:hidden;margin-top:.9vw;position:relative;}
  .tv-bar>span{display:block;height:100%;background:#7CAE86;}
  .tv-bar>i{position:absolute;top:0;bottom:0;width:2px;background:#FBF8F1;}
  .tv-oranje .tv-bar>span{background:#E8823B;}
  .tv-oranje .tv-big{color:#F6B98A;}
  .tv-doelrij{display:flex;align-items:center;gap:1.2vw;}
  .tv-ring{width:6.6vw;height:6.6vw;flex:none;}
  .tv-ring-n{font-family:Poppins,Inter,sans-serif;font-size:24px;font-weight:700;fill:#fff;}
  .tv-ring-d{font-size:9px;fill:#B5D0BC;}
  .tv-plus{color:#C9E0CE}.tv-min{color:#E8823B}
  .tv-chart{display:flex;align-items:flex-end;gap:.55vw;height:calc(100% - 3.4vw);padding-top:.5vw;}
  .tv-col{flex:1;display:flex;flex-direction:column;align-items:center;gap:.4vw;height:100%;justify-content:flex-end;}
  .tv-staven{display:flex;align-items:flex-end;gap:.15vw;height:100%;width:100%;justify-content:center;border-bottom:1px solid #3A7553;}
  .tv-staaf{width:40%;border-radius:.15vw .15vw 0 0;min-height:1px;}
  .tv-staaf.w{background:#7CAE86;}
  .tv-staaf.l{background:#E8823B;}
  .tv-dag{font-size:.7vw;color:#8FB49A;}
  .tv-dag.nu{color:#FBF8F1;font-weight:600;}
  .tv-legenda{position:absolute;top:1.3vw;right:1.5vw;display:flex;gap:1vw;font-size:.8vw;color:#B5D0BC;}
  .tv-legenda span::before{content:"";display:inline-block;width:.55vw;height:.55vw;border-radius:.1vw;margin-right:.35vw;vertical-align:middle;}
  .tv-legenda .w::before{background:#7CAE86}.tv-legenda .l::before{background:#E8823B}
  .tv-rij{display:flex;justify-content:space-between;font-size:1vw;margin-top:.75vw;}
  .tv-num{font-variant-numeric:tabular-nums;font-weight:600;color:#fff;}
  .tv-feed{display:flex;flex-direction:column;}
  .tv-item{display:grid;grid-template-columns:.5vw 1fr auto;gap:.9vw;align-items:center;padding:.75vw 0;border-bottom:1px solid #2D6646;}
  .tv-item:last-child{border-bottom:0;}
  .tv-ico{width:.5vw;height:.5vw;border-radius:50%;font-size:0;}
  .tv-ico.woning{background:#7CAE86}.tv-ico.lead{background:#E8823B}.tv-ico.betaling{background:#B5D0BC}
  .tv-it{font-size:.95vw;font-weight:500;color:#FBF8F1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
  .tv-is{font-size:.78vw;color:#9DBEA6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:.1vw;}
  .tv-tijdje{font-size:.78vw;color:#8FB49A;white-space:nowrap;}
  .tv-foot{display:flex;justify-content:space-between;align-items:center;font-size:.85vw;color:#8FB49A;border-top:1px solid #2D6646;padding-top:.9vw;}
  .tv-foot b{color:#FBF8F1;font-weight:600;margin-left:.35vw;}
  .tv-foot .st{display:flex;gap:2vw;}
  .tv-grid{grid-template-columns:repeat(5,1fr)!important;}
  .tv-main{display:grid;grid-template-columns:0.95fr 1.15fr 1.15fr 1fr;grid-template-rows:1fr 1fr;gap:1.2vw;min-height:0;}
  .tv-kaart{flex:1;min-height:0;width:100%;margin-top:.4vw;}
  .tv-kaartvoet{display:flex;justify-content:space-between;font-size:.72vw;color:#8FB49A;margin-top:.4vw;}
  .tv-main .tv-card{display:flex;flex-direction:column;}
  .tv-main .tv-chart,.tv-main .tv-lijn{flex:1;min-height:0;height:auto;}
  .tv-lijn{display:flex;flex-direction:column;}
  .tv-lijn svg{flex:1;width:100%;min-height:0;border-bottom:1px solid #3A7553;}
  .tv-as{display:flex;justify-content:space-between;font-size:.7vw;color:#8FB49A;margin-top:.4vw;}
  .tv-leeg{flex:1;display:grid;place-items:center;text-align:center;color:#8FB49A;font-size:.85vw;padding:0 2vw;}
  .tv-livepunt{display:inline-block;width:.6vw;height:.6vw;border-radius:50%;background:#7CAE86;margin-right:.5vw;vertical-align:middle;animation:tvl 2s ease-in-out infinite;}
  @keyframes tvl{0%,100%{opacity:1}50%{opacity:.35}}
  .tv-big.m{font-size:3.4vw;}
  .tv-leg{display:flex;gap:1vw;font-size:.8vw;color:#B5D0BC;white-space:nowrap;align-items:center;}
  .tv-leg span::before{content:"";display:inline-block;width:.55vw;height:.55vw;margin-right:.35vw;vertical-align:middle;}
  .tv-leg .w::before{background:#7CAE86}.tv-leg .c::before{background:#C9E0CE;border-radius:50%}.tv-leg .l::before{background:#E8823B}
  .tv-staaf[style*="transparent"]{min-height:0!important;}
  .tv-kopje{display:flex;justify-content:space-between;align-items:baseline;}
  .tv-kopje .tv-k{margin-bottom:.4vw;}
  .tv-kopje b{font-family:Poppins,Inter,sans-serif;font-size:1.3vw;font-weight:600;color:#fff;font-variant-numeric:tabular-nums;}
  `;

  return (
    <div className="tv">
      <style dangerouslySetInnerHTML={{ __html: css }} />
      <div id="tv-root">
        <div className="tv-head">
          <div className="tv-brand">
            <div className="tv-kop">Mooihuus<span style={{ color: "#E8823B", marginLeft: 0, fontWeight: 700 }}>.nl</span><span>Woonhuus · kantoor</span></div>
          </div>
          <TvKlok />
        </div>

        {/* Kerncijfers */}
        <div className="tv-grid">
          <div className="tv-card">
            <div className="tv-k"><span className="tv-livepunt" />Nu op de site</div>
            <div className="tv-big">{s.liveNu}</div>
            <div className="tv-sub">{s.uniekVandaag.toLocaleString("nl-NL")} bezoekers vandaag</div>
          </div>
          <div className="tv-card">
            <div className="tv-k">Instagram volgers</div>
            <div className="tv-big m">{ig.nu !== null ? ig.nu.toLocaleString("nl-NL") : "–"}</div>
            <div className="tv-sub">
              {!ig.actief ? "Instagram nog niet gekoppeld" : ig.verschil7d !== null ? (
                <><span className={ig.verschil7d >= 0 ? "tv-plus" : "tv-min"}>{ig.verschil7d >= 0 ? "+" : ""}{ig.verschil7d}</span> in 7 dagen</>
              ) : ig.nu === null ? "Even geen verbinding" : "@mooihuus.nl"}
            </div>
          </div>
          <div className="tv-card">
            <div className="tv-k">Woningen live</div>
            <div className="tv-big m">{b.woningen.live.toLocaleString("nl-NL")}</div>
            <div className="tv-bar"><span style={{ width: `${Math.max(1, pct(b.woningen.live, TV_DOELEN.woningenTotaal))}%` }} /></div>
            <div className="tv-sub">doel {TV_DOELEN.woningenTotaal.toLocaleString("nl-NL")} · {b.woningen.woonhuus} op Woonhuus</div>
          </div>
          <div className="tv-card">
            <div className="tv-k">Nieuwe woningen, 7 dagen</div>
            <div className="tv-doelrij">
              <Ring waarde={s.nieuwWeek} doel={TV_DOELEN.nieuwPerWeek} />
              <div className="tv-sub" style={{ marginTop: 0 }}>
                {s.nieuwWeek >= TV_DOELEN.nieuwPerWeek ? "Weekdoel gehaald" : `Nog ${TV_DOELEN.nieuwPerWeek - s.nieuwWeek} te gaan`}
                <br />vorige week {s.nieuwVorigeWeek}
              </div>
            </div>
          </div>
          <div className="tv-card tv-oranje">
            <div className="tv-k">Omzet {jaar}</div>
            <div className="tv-big m">{euro(Math.round(s.omzetJaar))}</div>
            <div className="tv-bar">
              <span style={{ width: `${Math.max(1, pct(s.omzetJaar, TV_DOELEN.omzetPerJaar))}%` }} />
              <i style={{ left: `${pct(omzetSchema, TV_DOELEN.omzetPerJaar)}%` }} />
            </div>
            <div className="tv-sub">doel {euro(TV_DOELEN.omzetPerJaar)}</div>
          </div>
        </div>

        {/* Grafieken en activiteit */}
        <div className="tv-main">
          <div className="tv-card" style={{ gridRow: "span 2" }}>
            <div className="tv-kopje"><div className="tv-k">Aanbod in Nederland</div><b>{punten.length.toLocaleString("nl-NL")}</b></div>
            <NlKaart punten={punten} />
            <div className="tv-kaartvoet"><div className="tv-leg"><span className="c">Mooihuus</span><span className="l">Woonhuus</span></div><span style={{ fontSize: ".55vw", opacity: .6 }}>kaart: SVG Maps, CC BY 4.0</span></div>
          </div>
          <div className="tv-card">
            <div className="tv-kopje"><div className="tv-k">Bezoekers vandaag, per uur</div><b>{s.uniekVandaag.toLocaleString("nl-NL")}</b></div>
            <Staven data={perUur24} max={maxUur} nuLaatste={false} />
          </div>
          <div className="tv-card">
            <div className="tv-kopje"><div className="tv-k">Bezoekers per dag, laatste 2 weken</div><b>{s.dagen.slice(0, -1).reduce((n, d) => n + d.bezoekers, 0).toLocaleString("nl-NL")}</b></div>
            <Lijn punten={s.dagen.slice(0, -1).map((d) => d.bezoekers)} kleur="#7CAE86" labels={[s.dagen[0].label, "gisteren"]} />
          </div>
          <div className="tv-card" style={{ gridRow: "span 2" }}>
            <div className="tv-k">Live activiteit</div>
            <div className="tv-feed">
              {s.activiteit.length === 0 && <div className="tv-sub">Nog geen activiteit.</div>}
              {s.activiteit.map((a, i) => (
                <div className="tv-item" key={i}>
                  <div className={`tv-ico ${a.soort}`} />
                  <div style={{ minWidth: 0 }}>
                    <div className="tv-it">{a.tekst}</div>
                    <div className="tv-is">{a.sub}</div>
                  </div>
                  <div className="tv-tijdje">{geleden(a.tijd)}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="tv-card">
            <div className="tv-kopje"><div className="tv-k">Instagram volgers, 30 dagen</div><b>{ig.nu !== null ? ig.nu.toLocaleString("nl-NL") : "–"}</b></div>
            {ig.actief ? (
              <Lijn punten={ig.dagen.map((d) => d.n)} kleur="#E8823B" labels={ig.dagen.length ? [kortDatum(ig.dagen[0].datum), "vandaag"] : ["", ""]} />
            ) : (
              <div className="tv-leeg">Instagram nog niet gekoppeld</div>
            )}
          </div>
          <div className="tv-card">
            <div className="tv-kopje"><div className="tv-k">Woningen en leads, 14 dagen</div><div className="tv-leg"><span className="w">woningen</span><span className="l">leads</span></div></div>
                        <Staven data={s.dagen.map((d, i) => ({ label: i === s.dagen.length - 1 ? "nu" : d.label, waarden: [{ v: d.woningen, c: "#7CAE86" }, { v: d.leads, c: "#E8823B" }] }))} max={maxDag} />
          </div>
        </div>

        <div className="tv-foot">
          <span>Ververst elke 30 seconden</span>
          <div className="st">
            <span>Te koop<b>{b.woningen.koop}</b></span>
            <span>Te huur<b>{b.woningen.huur}</b></span>
            <span>Makelaars<b>{b.gebruikers.zakelijk}</b></span>
            <span>Nieuwsbrief<b>{b.nieuwsbrief.toLocaleString("nl-NL")}</b></span>
            <span>Reviews<b>★ {b.reviews.gemiddeld.toFixed(1)}</b></span>
          </div>
          <span>mooihuus.nl</span>
        </div>
      </div>
    </div>
  );
}
