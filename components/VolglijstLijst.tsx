"use client";
import { useState } from "react";

type Item = { key: string; soort: string; label: string; url: string; reden: string; status?: string };

export function VolglijstLijst({ items }: { items: Item[] }) {
  const [st, setSt] = useState<Record<string, string | undefined>>(
    Object.fromEntries(items.map((i) => [i.key, i.status === "getoond" ? undefined : i.status])),
  );
  async function zet(key: string, status: "gevolgd" | "overslaan" | "open") {
    setSt((s) => ({ ...s, [key]: status === "open" ? undefined : status }));
    await fetch("/api/beheer/volglijst", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, status }),
    }).catch(() => null);
  }
  const klaar = Object.values(st).filter(Boolean).length;
  return (
    <div>
      <div className="mb-3 text-sm text-gray-600">{klaar} van {items.length} afgehandeld</div>
      <ul className="space-y-2">
        {items.map((it) => {
          const s = st[it.key];
          return (
            <li key={it.key} className={`rounded-xl border p-3 flex items-center gap-3 ${s ? "opacity-50" : ""}`}>
              <div className="flex-1 min-w-0">
                <div className="font-semibold truncate">{it.label}</div>
                <div className="text-xs text-gray-500">{it.reden}</div>
              </div>
              {s ? (
                <button onClick={() => zet(it.key, "open")} className="text-xs underline">
                  {s === "gevolgd" ? "Gevolgd" : "Overgeslagen"} · terug
                </button>
              ) : (
                <div className="flex gap-1.5 shrink-0">
                  <a href={it.url} target="_blank" rel="noopener noreferrer"
                     className="rounded-lg bg-[#2C6B45] text-white text-sm px-3 py-1.5">Open</a>
                  <button onClick={() => zet(it.key, "gevolgd")} className="rounded-lg border text-sm px-2.5 py-1.5">✓</button>
                  <button onClick={() => zet(it.key, "overslaan")} className="rounded-lg border text-sm px-2.5 py-1.5">✕</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
