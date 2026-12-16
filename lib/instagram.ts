// Directe Instagram-plaatsing.
//
// Werkt met:
//  - het Instagram-login-token (begint met "IG", via graph.instagram.com; automatisch ververst), of
//  - een ouder Facebook-token IG_ACCESS_TOKEN (graph.facebook.com).
//  IG_BUSINESS_ID is het Instagram-account-ID.
//
// Er wordt NOOIT iets geplaatst zonder akkoord: de scheduler plaatst alleen posts
// met status "goedgekeurd" (Jasper keurt ze goed in Beheer > Social).
// De foto moet een publieke JPEG-URL zijn (Instagram accepteert geen PNG of WebP).

import { statsToken } from "./instagramStats";

const GRAPH_FB = "https://graph.facebook.com/v21.0";
const GRAPH_IG = "https://graph.instagram.com/v21.0";

function igToken(): string {
  return process.env.IG_ACCESS_TOKEN || statsToken() || "";
}

export function instagramEnabled(): boolean {
  return !!(igToken() && process.env.IG_BUSINESS_ID);
}

export type InstagramResultaat = { ok: boolean; id?: string; error?: string };

export async function postToInstagram(opts: { imageUrl?: string; caption: string }): Promise<InstagramResultaat> {
  if (!instagramEnabled()) return { ok: false, error: "Instagram niet geconfigureerd" };
  if (!opts.imageUrl) return { ok: false, error: "Geen foto beschikbaar" };
  const token = igToken();
  const ig = process.env.IG_BUSINESS_ID!;
  const GRAPH = token.startsWith("IG") ? GRAPH_IG : GRAPH_FB;
  try {
    // 1) Media-container aanmaken.
    const createBody = new URLSearchParams({ image_url: opts.imageUrl, caption: opts.caption || "", access_token: token });
    const c1 = new AbortController();
    const t1 = setTimeout(() => c1.abort(), 20000);
    const createRes = await fetch(`${GRAPH}/${ig}/media`, { method: "POST", body: createBody, signal: c1.signal });
    clearTimeout(t1);
    const createData: any = await createRes.json().catch(() => ({}));
    if (!createRes.ok || !createData?.id) {
      return { ok: false, error: createData?.error?.message || `container ${createRes.status}` };
    }
    const creationId = String(createData.id);

    // 1b) Wachten tot Instagram de foto heeft verwerkt (max ~30 s).
    for (let i = 0; i < 10; i++) {
      const st: any = await fetch(`${GRAPH}/${creationId}?fields=status_code&access_token=${encodeURIComponent(token)}`, { cache: "no-store" })
        .then((r) => r.json()).catch(() => ({}));
      if (st?.status_code === "FINISHED") break;
      if (st?.status_code === "ERROR") return { ok: false, error: "Instagram kon de foto niet verwerken" };
      await new Promise((r) => setTimeout(r, 3000));
    }

    // 2) Publiceren.
    const pubBody = new URLSearchParams({ creation_id: creationId, access_token: token });
    const c2 = new AbortController();
    const t2 = setTimeout(() => c2.abort(), 20000);
    const pubRes = await fetch(`${GRAPH}/${ig}/media_publish`, { method: "POST", body: pubBody, signal: c2.signal });
    clearTimeout(t2);
    const pubData: any = await pubRes.json().catch(() => ({}));
    if (!pubRes.ok || !pubData?.id) {
      return { ok: false, error: pubData?.error?.message || `publish ${pubRes.status}` };
    }
    return { ok: true, id: String(pubData.id) };
  } catch (e: any) {
    return { ok: false, error: e?.name === "AbortError" ? "Time-out" : "Verbindingsfout" };
  }
}
