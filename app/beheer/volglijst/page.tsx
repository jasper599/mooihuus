import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { volglijstVandaag } from "@/lib/volglijst";
import { VolglijstLijst } from "@/components/VolglijstLijst";

export const dynamic = "force-dynamic";
export const metadata = { title: "Volglijst · Mooihuus", robots: { index: false, follow: false } };

export default async function Volglijst() {
  const session = await getServerSession(authOptions);
  if ((session?.user as any)?.rol !== "beheerder") redirect("/inloggen");
  const { dag, items, overInPool } = await volglijstVandaag();
  return (
    <main className="max-w-xl mx-auto px-4 py-6">
      <h1 className="text-2xl font-bold">Volglijst @mooi.huus</h1>
      <p className="text-sm text-gray-600 mt-1 mb-4">
        {new Date(dag).toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long" })} · Guus zet dit klaar, jij volgt zelf.
        Tik Open, volg het account in Instagram en tik daarna ✓. Niet passend? Tik ✕, dan komt het nooit meer terug.
      </p>
      {items.length ? <VolglijstLijst items={items} /> : <p>Geen accounts gevonden vandaag.</p>}
      <p className="text-xs text-gray-500 mt-6">
        Nog {overInPool} accounts in de voorraad. Parken openen de zoekfunctie van Instagram, omdat Instagram geen accounts op naam laat opzoeken.
        Volg niet meer dan zo&apos;n 40 per dag, anders kan Instagram het account tijdelijk blokkeren.
      </p>
    </main>
  );
}
