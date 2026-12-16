import { headers } from "next/headers";
import { Site, siteVanHost } from "./site";

// De etalage van het huidige verzoek (server components / route handlers).
export function huidigeSite(): Site {
  const h = headers();
  const x = h.get("x-site");
  if (x === "woonhuus" || x === "mooihuus") return x;
  return siteVanHost(h.get("host"));
}

// De huisstijl van het huidige verzoek. Gelijk aan de etalage, behalve op de
// accountpagina's van Mooihuus.nl voor wie vanaf Woonhuus.nl komt.
export function huidigeSkin(): Site {
  const h = headers();
  if (h.get("x-skin") === "woonhuus") return "woonhuus";
  return huidigeSite();
}

// Eigen merk op een eigen domein (Rendementscheck, Wat een parel): zelfde
// platform en Huus B.V., andere uitstraling. De middleware zet x-merk.
export type Merk = "rendement" | "parel";
export function huidigMerk(): Merk | null {
  const m = headers().get("x-merk");
  return m === "rendement" || m === "parel" ? m : null;
}
