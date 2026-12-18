import { NextResponse } from "next/server";
import { getPayments, updatePayment } from "@/lib/db";
import { mollieRuweStatus } from "@/lib/mollie";
import { markPaymentPaid } from "@/lib/payments";
import { meldJasperOpAchtergrond } from "@/lib/guus-melding";

function euroKort(n: number): string {
  return "€" + (Math.round((n || 0) * 100) / 100).toLocaleString("nl-NL");
}

// Echte Mollie-webhook. Mollie POST't hier het payment-id na een statuswijziging.
export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const mollieId = String(form.get("id") || "");
    if (!mollieId) return NextResponse.json({ ok: true });

    const payment = getPayments().find((p) => p.mollieId === mollieId);
    if (!payment) return NextResponse.json({ ok: true });

    // Afgebroken of verlopen iDEAL-betalingen laten de factuur gewoon open staan:
    // de klant kan via de link in de mail opnieuw betalen (er komt dan een verse
    // Mollie-betaling). Alleen een echt mislukte betaling wordt vastgelegd.
    const status = await mollieRuweStatus(mollieId);
    if (status === "paid") {
      await markPaymentPaid(payment.id, "iDEAL");
    } else if (status === "failed" && payment.status !== "failed" && payment.status !== "paid") {
      // Echt mislukte betaling (geen afgebroken/verlopen): vastleggen en Jasper
      // een WhatsAppje via Max sturen dat er mogelijk iets misgaat met betalen.
      updatePayment(payment.id, { status: "failed" });
      const wat = payment.omschrijving || payment.soort || "een betaling";
      meldJasperOpAchtergrond(
        `Betaling mislukt: ${wat} van ${euroKort(payment.bedrag)}. Check even of er iets misgaat met betalen op de site.`,
        { urgent: true }
      );
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: true });
  }
}
