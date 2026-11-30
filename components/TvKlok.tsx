"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

// Klok + verversing voor het tv-dashboard (/tv).
// - elke seconde de klok
// - elke 30s de serverdata zacht verversen (geen knipperende pagina)
// - elke 6 uur een volledige herlaad (houdt de browser op de tv fris)
// - elke 3 minuten schuift de hele pagina een paar pixels (tegen inbranden)
export function TvKlok() {
  const router = useRouter();
  const [tijd, setTijd] = useState("");
  const [datum, setDatum] = useState("");

  useEffect(() => {
    const tick = () => {
      const d = new Date();
      setTijd(d.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" }));
      const ds = d.toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long" });
      setDatum(ds.charAt(0).toUpperCase() + ds.slice(1));
    };
    tick();
    const a = setInterval(tick, 1000);
    const b = setInterval(() => router.refresh(), 30_000);
    const c = setTimeout(() => window.location.reload(), 6 * 60 * 60 * 1000);
    let stap = 0;
    const verschuif = [
      [0, 0], [3, 2], [-2, 3], [2, -3], [-3, -2],
    ];
    const d = setInterval(() => {
      stap = (stap + 1) % verschuif.length;
      const el = document.getElementById("tv-root");
      if (el) el.style.transform = `translate(${verschuif[stap][0]}px, ${verschuif[stap][1]}px)`;
    }, 3 * 60 * 1000);
    return () => {
      clearInterval(a);
      clearInterval(b);
      clearTimeout(c);
      clearInterval(d);
    };
  }, [router]);

  return (
    <div className="tv-klok">
      <div className="tv-tijd">{tijd || "--:--"}</div>
      <div className="tv-datum">{datum}</div>
    </div>
  );
}
