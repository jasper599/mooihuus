import { NextResponse } from "next/server";
import crypto from "crypto";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { leesFraudeRapport, fraudeModus } from "@/lib/fraude";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Rapport van de Fraudewachter. Alleen lezen.
// Toegang: ingelogd als beheerder, of met header x-kantoor-token = KANTOOR_STATUS_TOKEN (voor Max).
function tokenGeldig(k: string | null): boolean {
  const echt = process.env.KANTOOR_STATUS_TOKEN || "";
  if (!echt || echt.length < 24 || !k) return false;
  const a = crypto.createHash("sha256").update(k).digest();
  const b = crypto.createHash("sha256").update(echt).digest();
  return crypto.timingSafeEqual(a, b);
}

export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  const beheer = (session?.user as any)?.rol === "beheerder";
  if (!beheer && !tokenGeldig(req.headers.get("x-kantoor-token"))) {
    return new NextResponse("Not found", { status: 404 });
  }
  const r = leesFraudeRapport();
  return NextResponse.json(
    { modus: fraudeModus(), rapport: r },
    { headers: { "Cache-Control": "no-store" } }
  );
}
