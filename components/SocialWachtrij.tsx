"use client";

import { useState } from "react";

type Post = {
  id: string;
  titel: string;
  status: string;
  prioriteit: boolean;
  bron: string;
  tekst?: string;
  ingeplandVoor?: string;
  notitie?: string;
  fotoUrl?: string;
  fotoKeuze?: string[];
  aangemaakt: string;
};

const LABEL: Record<string, { txt: string; cls: string }> = {
  wachtrij: { txt: "In wachtrij", cls: "text-oranje-dk" },
  concept: { txt: "Wacht op jouw akkoord", cls: "text-oranje-dk font-semibold" },
  goedgekeurd: { txt: "Goedgekeurd, wordt op het tijdstip geplaatst", cls: "text-bosgroen" },
  ingepland: { txt: "Ingepland", cls: "text-bosgroen" },
  geplaatst: { txt: "Geplaatst ✓", cls: "text-bosgroen" },
  mislukt: { txt: "Geannuleerd", cls: "text-grijs" },
};

// Voorbeeld zoals de post in de Instagram-feed van @mooi.huus komt te staan.
// Instagram toont de foto in de eigen verhouding (tussen 4:5 en 1,91:1) en de
// eerste ~125 tekens van de caption, met "meer" om de rest te lezen.
function InstaVoorbeeld({ foto, tekst }: { foto?: string; tekst?: string }) {
  const [open, setOpen] = useState(false);
  const caption = tekst || "";
  const kort = caption.length > 125 && !open ? caption.slice(0, 125).replace(/\s+\S*$/, "") : caption;
  return (
    <div className="mt-2 w-full max-w-[380px] rounded-xl border border-[#dbdbdb] bg-white text-[#262626] overflow-hidden" style={{ fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" }}>
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <span className="rounded-full p-[2px]" style={{ background: "linear-gradient(45deg,#f9ce34,#ee2a7b,#6228d7)" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.png" alt="" className="w-8 h-8 rounded-full border-2 border-white bg-white object-cover" />
        </span>
        <span className="text-[13.5px] font-semibold">mooi.huus</span>
        <span className="ml-auto text-lg leading-none">···</span>
      </div>
      {foto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={foto} alt="" className="w-full block bg-[#efefef]" />
      ) : (
        <div className="w-full aspect-square bg-[#efefef] grid place-items-center text-xs text-[#8e8e8e]">Geen foto</div>
      )}
      <div className="px-3 pt-2.5 pb-3">
        <div className="flex items-center gap-3.5 text-[22px] leading-none mb-2" aria-hidden>
          <span>♡</span><span>💬</span><span>➤</span><span className="ml-auto">🔖</span>
        </div>
        <div className="text-[13.5px] leading-[18px] whitespace-pre-wrap">
          <span className="font-semibold mr-1">mooi.huus</span>
          {kort}
          {kort !== caption && (
            <button type="button" onClick={() => setOpen(true)} className="text-[#8e8e8e] ml-1">... meer</button>
          )}
        </div>
        <div className="text-[10.5px] uppercase tracking-wide text-[#8e8e8e] mt-1.5">Voorbeeld · nog niet geplaatst</div>
      </div>
    </div>
  );
}

export function SocialWachtrij({ posts, metricool, direct = false }: { posts: Post[]; metricool: boolean; direct?: boolean }) {
  const [rows, setRows] = useState(posts);
  const [busy, setBusy] = useState("");
  const [bewerkId, setBewerkId] = useState("");
  const [concept, setConcept] = useState("");
  const [voorbeeld, setVoorbeeld] = useState<Record<string, boolean>>({});
  const [fotoOpen, setFotoOpen] = useState("");
  const [opmOpen, setOpmOpen] = useState("");
  const [opm, setOpm] = useState("");
  const [onthoud, setOnthoud] = useState(false);

  async function doe(id: string, actie: string, extra?: Record<string, unknown>) {
    setBusy(id + actie);
    const res = await fetch("/api/beheer/social", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, actie, ...extra }),
    });
    const d = await res.json().catch(() => ({}));
    setBusy("");
    if (res.ok) {
      setRows((rs) =>
        rs.map((r) =>
          r.id === id
            ? {
                ...r,
                status: d.status ?? r.status,
                ingeplandVoor: d.ingeplandVoor ?? r.ingeplandVoor,
                tekst: d.tekst ?? r.tekst,
                fotoUrl: d.fotoUrl ?? r.fotoUrl,
              }
            : r
        )
      );
      if (typeof d.tekst === "string" && id === bewerkId) setConcept(d.tekst);
    } else {
      alert(d.error || "Er ging iets mis.");
    }
  }

  function openBewerk(p: Post) {
    setBewerkId(p.id);
    setConcept(p.tekst || "");
  }

  if (rows.length === 0) {
    return <p className="text-grijs text-sm">Nog geen social-posts in de wachtrij. Een betaalde ‘Social spotlight’ verschijnt hier automatisch — met voorrang.</p>;
  }

  return (
    <div>
      <div className={`text-sm mb-3 ${direct || metricool ? "text-bosgroen" : "text-oranje-dk"}`}>
        {direct
          ? "✓ Instagram rechtstreeks gekoppeld. Er gaat niets online zonder jouw akkoord: Guus zet concepten klaar, jij keurt ze goed en dan plaatst hij ze op het geplande tijdstip."
          : metricool
          ? "✓ Metricool gekoppeld — posts worden automatisch ingepland en gepubliceerd op Instagram. Je hoeft hier niets te doen; dit is puur een overzicht. Je kunt een post desgewenst nog aanpassen of annuleren."
          : "○ Metricool nog niet gekoppeld. Posts staan met voorrang in de wachtrij; plaats ze handmatig en markeer ze hier als geplaatst. (Stel de METRICOOL_-variabelen in om automatisch in te plannen.)"}
      </div>
      <div className="space-y-2">
        {rows.map((p) => {
          const l = LABEL[p.status] || LABEL.wachtrij;
          return (
            <div key={p.id} className="card flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                {p.fotoUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.fotoUrl} alt="" className="w-28 h-28 object-cover rounded-lg mb-2" loading="lazy" />
                )}
                <div className="flex items-center gap-2">
                  {p.prioriteit && <span className="pill bg-oranje text-white">Voorrang</span>}
                  <span className="font-display font-semibold text-bosgroen-dk truncate">{p.titel}</span>
                </div>
                <div className="text-xs text-grijs mt-0.5">
                  {p.bron === "bestelling" ? "Betaalde bestelling" : p.bron === "automatisch" ? "Automatisch" : "Handmatig"} · <span className={l.cls}>{l.txt}</span>
                  {p.ingeplandVoor && <> · gepland: {new Date(p.ingeplandVoor).toLocaleString("nl-NL")}</>}
                </div>
                {bewerkId === p.id ? (
                  <div className="mt-2">
                    <textarea
                      value={concept}
                      onChange={(e) => setConcept(e.target.value)}
                      rows={6}
                      className="field w-full text-sm whitespace-pre-wrap"
                      placeholder="Caption voor Instagram…"
                    />
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      <button
                        onClick={() => doe(p.id, "bewerken", { tekst: concept })}
                        disabled={!!busy || !concept.trim()}
                        className="btn text-xs py-1 px-2"
                      >
                        {busy === p.id + "bewerken" ? "…" : "Opslaan"}
                      </button>
                      <button
                        onClick={() => doe(p.id, "genereren")}
                        disabled={!!busy}
                        className="btn btn-ghost text-xs py-1 px-2"
                        title="Laat de AI een nieuwe caption schrijven"
                      >
                        {busy === p.id + "genereren" ? "AI schrijft…" : "✨ AI opnieuw"}
                      </button>
                      <button onClick={() => setBewerkId("")} className="text-grijs text-xs underline">
                        sluiten
                      </button>
                      <span className="text-[0.68rem] text-grijs ml-auto">{concept.length} tekens</span>
                    </div>
                  </div>
                ) : (
                  p.tekst && (
                    <div className="mt-1">
                      <div className="text-sm text-grijs italic whitespace-pre-wrap">“{p.tekst}”</div>
                      {p.status !== "geplaatst" && (
                        <button onClick={() => openBewerk(p)} className="text-bosgroen text-xs underline mt-0.5">
                          ✏️ caption bewerken
                        </button>
                      )}
                    </div>
                  )
                )}
                {p.status !== "geplaatst" && p.status !== "mislukt" && (
                  <button
                    onClick={() => setVoorbeeld((v) => ({ ...v, [p.id]: !v[p.id] }))}
                    className="text-bosgroen text-xs underline mt-1 block"
                  >
                    {voorbeeld[p.id] ? "voorbeeld verbergen" : "📱 bekijk zoals op Instagram"}
                  </button>
                )}
                {(p.status === "concept" || p.status === "goedgekeurd") && (
                  <div className="flex flex-wrap gap-3 mt-1">
                    {(p.fotoKeuze?.length || 0) > 1 && (
                      <button onClick={() => setFotoOpen(fotoOpen === p.id ? "" : p.id)} className="text-bosgroen text-xs underline">📷 andere foto</button>
                    )}
                    <button onClick={() => { setOpmOpen(opmOpen === p.id ? "" : p.id); setOpm(""); setOnthoud(false); }} className="text-bosgroen text-xs underline">💬 opmerking voor Guus</button>
                  </div>
                )}
                {fotoOpen === p.id && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {(p.fotoKeuze || []).map((u) => (
                      <button key={u} onClick={() => doe(p.id, "foto", { fotoUrl: u })} disabled={!!busy}
                        className={`rounded-md overflow-hidden border-2 ${u === p.fotoUrl ? "border-bosgroen" : "border-transparent"}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={u} alt="" className="w-20 h-20 object-cover" loading="lazy" />
                      </button>
                    ))}
                  </div>
                )}
                {opmOpen === p.id && (
                  <div className="mt-2 max-w-md">
                    <textarea value={opm} onChange={(e) => setOpm(e.target.value)} rows={3} className="field w-full text-sm"
                      placeholder="Bijv. korter, minder emoji, noem het zwembad, geen 'link in bio' op de eerste regel…" />
                    <label className="flex items-center gap-1.5 text-xs text-grijs mt-1">
                      <input type="checkbox" checked={onthoud} onChange={(e) => setOnthoud(e.target.checked)} />
                      Onthoud dit voor alle volgende posts
                    </label>
                    <button onClick={async () => { await doe(p.id, "opmerking", { opmerking: opm, onthoud }); setOpmOpen(""); }}
                      disabled={!!busy || !opm.trim()} className="btn text-xs py-1 px-2 mt-1.5">
                      {busy === p.id + "opmerking" ? "Guus past aan…" : "Pas caption aan"}
                    </button>
                  </div>
                )}
                {voorbeeld[p.id] && <InstaVoorbeeld foto={p.fotoUrl} tekst={bewerkId === p.id ? concept : p.tekst} />}
                {p.notitie && <div className="text-xs text-[#8A2E22] mt-1">{p.notitie}</div>}
              </div>
              <div className="flex flex-wrap gap-1.5 shrink-0">
                {direct && p.status === "concept" && (
                  <button onClick={() => doe(p.id, "goedkeuren")} disabled={!!busy} className="btn btn-green text-xs py-1 px-2">
                    {busy === p.id + "goedkeuren" ? "…" : "✓ Goedkeuren"}
                  </button>
                )}
                {direct && p.status === "goedgekeurd" && (
                  <button onClick={() => doe(p.id, "terugnaarconcept")} disabled={!!busy} className="text-grijs text-xs underline">
                    akkoord intrekken
                  </button>
                )}
                {/* Zonder Metricool: handmatige plaatsing. Mét Metricool loopt alles
                    automatisch, dus dan alleen 'annuleren' als nood-/stopknop. */}
                {!metricool && !direct && (
                  p.status !== "geplaatst" ? (
                    <button onClick={() => doe(p.id, "geplaatst")} disabled={!!busy} className="btn text-xs py-1 px-2">
                      {busy === p.id + "geplaatst" ? "…" : "Markeer geplaatst"}
                    </button>
                  ) : (
                    <button onClick={() => doe(p.id, "wachtrij")} disabled={!!busy} className="text-grijs text-xs underline">
                      terug naar wachtrij
                    </button>
                  )
                )}
                {p.status !== "mislukt" && p.status !== "geplaatst" && (
                  <button onClick={() => doe(p.id, "annuleren")} disabled={!!busy} className="text-oranje-dk text-xs underline">
                    annuleren
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
