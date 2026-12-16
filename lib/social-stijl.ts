import fs from "fs";
import path from "path";
import { vraagAnthropic } from "./anthropic";

// ------------------------------------------------------------------
// Huisstijl voor Instagram-captions van Mooihuus.
// - Nooit gedachtestreepjes (— of –, en " - " midden in een zin): leest als AI.
// - Opmerkingen die Jasper bij een concept geeft en laat onthouden, gelden
//   voortaan voor alle nieuwe captions (social-stijl.json op het volume).
// ------------------------------------------------------------------

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
const FILE = path.join(DATA_DIR, "social-stijl.json");

export function zonderStreepjes(t: string): string {
  return (t || "")
    .replace(/[ \t]*[—–][ \t]*\n/g, ",\n")           // streepje aan het eind van een regel: komma
    .replace(/\n[ \t]*[—–][ \t]*/g, "\n")            // streepje aan het begin van een regel
    .replace(/(\S)[ \t]*[—–][ \t]*(\S)/g, "$1, $2")  // midden in een zin: komma
    .replace(/(\S) - (\S)/g, "$1, $2")               // los minteken tussen woorden
    .replace(/,\s*,/g, ",")
    .replace(/[—–]/g, "")
    .trim();
}

export function stijlRegels(): string[] {
  try {
    const x = JSON.parse(fs.readFileSync(FILE, "utf8"));
    return Array.isArray(x) ? x.map(String).slice(-30) : [];
  } catch {
    return [];
  }
}

export function onthoudStijlRegel(regel: string): void {
  const r = regel.trim().slice(0, 300);
  if (!r) return;
  const alle = stijlRegels().filter((x) => x.toLowerCase() !== r.toLowerCase());
  alle.push(r);
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(alle.slice(-30)));
  } catch { /* geen schrijfrechten */ }
}

export function stijlPrompt(): string {
  const eigen = stijlRegels();
  return (
    "- Gebruik NOOIT gedachtestreepjes (— of –) en geen los streepje midden in een zin; gebruik een komma of een punt.\n" +
    (eigen.length ? eigen.map((r) => `- ${r}`).join("\n") + "\n" : "")
  );
}

// Herschrijft een caption met een opmerking van Jasper. Gooit nooit; geeft bij een fout de oude tekst terug.
export async function herschrijfCaption(caption: string, opmerking: string): Promise<string> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return caption;
  const r = await vraagAnthropic(key, {
    system:
      "Je past Instagram-captions aan voor Mooihuus.nl (recreatiewoningen en vakantiehuizen). Nederlands, warm en kort. " +
      "Behoud prijs, locatie en 'link in bio'. Verzin niets.\nHuisstijl:\n" + stijlPrompt() +
      "Geef ALLEEN de nieuwe caption terug, zonder aanhalingstekens of toelichting.",
    messages: [{ role: "user", content: `Huidige caption:\n${caption}\n\nOpmerking van de eigenaar:\n${opmerking}\n\nSchrijf de verbeterde caption.` }],
    max_tokens: 600,
    voorkeur: "haiku",
    timeoutMs: 20000,
  }).catch(() => ({} as any));
  return r?.text ? zonderStreepjes(r.text.trim().replace(/^["“]+|["”]+$/g, "")) : caption;
}
