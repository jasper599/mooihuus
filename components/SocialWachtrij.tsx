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

export function SocialWachtrij({ posts, metricool, direct = false }: { posts: Post[]; metricool: boolean; direct?: boolean }) {
  const [rows, setRows] = useState(posts);
  const [busy, setBusy] = useState("");
  const [bewerkId, setBewerkId] = useState("");
  const [concept, setConcept] = useState("");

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
