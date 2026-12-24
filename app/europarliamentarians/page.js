import Link from 'next/link';
import GreekMepDirectory from './GreekMepDirectory';
import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata(
  'Ευρωβουλευτές της Ελλάδας',
  'Ποιοι εκπροσωπούν την Ελλάδα στο Ευρωπαϊκό Κοινοβούλιο, πώς εκλέγονται και τι αποφασίζουν.',
  '/europarliamentarians',
);

export default function GreekMepsPage() {
  return (
    <div className="app-container max-w-6xl py-8 text-slate-900">
      <Link href="/locations/greece#location-roles" className="text-sm font-semibold text-blue-700 hover:underline">
        ← Ελλάδα · Εκπρόσωποι και ρόλοι
      </Link>
      <h1 className="mt-5 text-3xl font-bold tracking-tight">Ευρωβουλευτές της Ελλάδας</h1>
      <p className="mt-2 text-slate-600">Η Ελλάδα έχει 21 έδρες στο Ευρωπαϊκό Κοινοβούλιο για την περίοδο 2024–2029.</p>
      <div className="my-7 grid gap-5 rounded-xl border border-brand-border bg-white p-5 text-sm leading-6 sm:p-6 lg:grid-cols-3">
        <section>
          <h2 className="mb-2 text-lg font-semibold">Πότε ψηφίζουμε;</h2>
          <p>Οι πολίτες εκλέγουν απευθείας τους ευρωβουλευτές κάθε πέντε χρόνια.
            Στην Ελλάδα οι τελευταίες ευρωεκλογές έγιναν στις <strong>9 Ιουνίου 2024</strong>.
            Οι επόμενες αναμένονται το <strong>2029</strong>.</p>
        </section>
        <section>
          <h2 className="mb-2 text-lg font-semibold">Πώς εκλέγονται;</h2>
          <p>Όλη η Ελλάδα είναι μία εκλογική περιφέρεια. Το 2024 κάθε ψηφοφόρος επέλεξε ένα ψηφοδέλτιο
            και μπορούσε να βάλει έως τέσσερις σταυρούς. Οι έδρες μοιράστηκαν αναλογικά στους συνδυασμούς
            με τουλάχιστον 3% των έγκυρων ψήφων. Αν ένας συνδυασμός κέρδισε τρεις έδρες, εκλέχθηκαν
            οι τρεις υποψήφιοί του με τους περισσότερους σταυρούς.</p>
          <a className="mt-2 inline-block font-semibold text-blue-700 hover:underline" href="https://elections.europa.eu/el/how-to-vote/gr/">Εκλογικοί κανόνες του 2024 ↗</a>
        </section>
        <section>
          <h2 className="mb-2 text-lg font-semibold">Τι κάνουν;</h2>
          <p>Στις επιτροπές εξετάζουν προτάσεις και εισηγούνται αλλαγές. Στην ολομέλεια ψηφίζουν
            για νόμους της ΕΕ και τον προϋπολογισμό, που συναποφασίζουν με το Συμβούλιο της ΕΕ.
            Ελέγχουν την Ευρωπαϊκή Επιτροπή, εκλέγουν τον πρόεδρό της και εξετάζουν αναφορές πολιτών.</p>
          <a className="mt-2 inline-block font-semibold text-blue-700 hover:underline" href="https://european-union.europa.eu/institutions-law-budget/institutions-and-bodies/search-all-eu-institutions-and-bodies/european-parliament_el">Αρμοδιότητες του Κοινοβουλίου ↗</a>
        </section>
      </div>
      <GreekMepDirectory />
    </div>
  );
}
