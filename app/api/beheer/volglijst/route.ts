import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { zetVolgStatus } from "@/lib/volglijst";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Markeer een account op de volglijst als gevolgd / overslaan / weer open. Alleen beheerders.
export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if ((session?.user as any)?.rol !== "beheerder") {
    return NextResponse.json({ error: "Geen toegang." }, { status: 403 });
  }
  const b = await req.json().catch(() => ({}));
  const status = String(b.status || "");
  if (!["gevolgd", "overslaan", "open"].includes(status)) {
    return NextResponse.json({ error: "Onbekende status." }, { status: 400 });
  }
  const ok = zetVolgStatus(String(b.key || ""), status as any);
  return NextResponse.json({ ok });
}
