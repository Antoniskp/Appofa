import Link from 'next/link';
import StaticPageLayout from '@/components/StaticPageLayout';

const title = 'Διαφάνεια και μεθοδολογία';
const description = 'Πού φιλοξενείται η Απόφαση, τι καταγράφεται όταν ψηφίζετε, πώς επιλέγουμε ειδήσεις και πού μπορείτε να ζητήσετε διόρθωση.';
const url = `${process.env.SITE_URL || 'https://appofasi.gr'}/transparency`;
const repository = 'https://github.com/Antoniskp/Appofa';
const link = 'font-medium text-blue-800 underline underline-offset-4 hover:text-blue-600';
const heading = 'text-2xl font-semibold tracking-tight';

export const metadata = {
  title, description,
  openGraph: { title, description, url, type: 'website' },
  twitter: { card: 'summary', title, description },
  alternates: { canonical: url },
};

export default function TransparencyPage() {
  return (
    <StaticPageLayout
      title={title}
      breadcrumb={<Link href="/pages" className="hover:underline">← Σελίδες</Link>}
      showHelpfulLinks={false}
    >
      <section className="space-y-4">
        <h2 id="reading-section-1" className={heading}>Πού λειτουργεί η Απόφαση</h2>
        <dl className="divide-y divide-brand-border rounded-xl border border-brand-border bg-ivory px-5">
          <div className="py-4">
            <dt className="font-semibold">Κύριος διακομιστής</dt>
            <dd>
              Η Απόφαση φιλοξενείται σε εικονικό ιδιωτικό διακομιστή (VPS) της{' '}
              <a className={link} href="https://cyberfolks.ro/servere-vps/">cyber_Folks</a>.
              Ο πάροχος αναφέρει ότι οι διακομιστές αυτής της υπηρεσίας βρίσκονται στη Ρουμανία,
              στην Ευρωπαϊκή Ένωση.
            </dd>
          </div>
          <div className="py-4">
            <dt className="font-semibold">Προσωπικός υπολογιστής</dt>
            <dd>Προς το παρόν, ο δημιουργός της Απόφασης χρησιμοποιεί και τον προσωπικό του υπολογιστή για μέρος των εργασιών της πλατφόρμας.</dd>
          </div>
        </dl>
        <p>
          Η τοποθεσία του διακομιστή από μόνη της δεν εγγυάται ότι όλα τα δεδομένα παραμένουν
          στην ΕΕ ή ότι πληρούνται όλες οι απαιτήσεις του Γενικού Κανονισμού για την Προστασία
          Δεδομένων (ΓΚΠΔ). Σημασία έχουν επίσης η πρόσβαση στις συσκευές, τα αντίγραφα ασφαλείας
          και οι εξωτερικές υπηρεσίες που χρησιμοποιούμε.
        </p>
        <p>
          Στην <Link className={link} href="/privacy">Πολιτική Απορρήτου</Link> θα βρείτε ποια
          δεδομένα συλλέγουμε, πώς τα χρησιμοποιούμε και πώς μπορείτε να ασκήσετε τα δικαιώματά σας.
        </p>
      </section>

      <section className="space-y-3">
        <h2 id="reading-section-2" className={heading}>Πώς επιλέγουμε ειδήσεις</h2>
        <p>
          Συγκεντρώνουμε δημοσιεύματα από ελληνικά και διεθνή μέσα, επίσημες ανακοινώσεις
          και συνεισφορές της κοινότητας. Για την επιλογή των πηγών εξετάζουμε την ακρίβεια
          προηγούμενων δημοσιευμάτων, τις παραπομπές τους και την ποικιλία των απόψεων που καλύπτουν.
        </p>
        <p>
          Ομαδοποιούμε τις ειδήσεις ανά θέμα για να μπορείτε να συγκρίνετε πώς παρουσιάζουν
          διαφορετικά μέσα το ίδιο γεγονός. Η εμφάνιση μιας είδησης στην Απόφαση δεν σημαίνει
          ότι έχουμε επαληθεύσει κάθε ισχυρισμό της. Ακολουθήστε τον σύνδεσμο προς την αρχική
          πηγή για να διαβάσετε ολόκληρο το δημοσίευμα.
        </p>
      </section>

      <section className="space-y-4">
        <h2 id="reading-section-3" className={heading}>Τι δείχνουν οι ψηφοφορίες</h2>
        <p>
          Τα ποσοστά αφορούν μόνο όσους επέλεξαν να ψηφίσουν. Η συμμετοχή είναι εθελοντική,
          το δείγμα δεν επιλέγεται τυχαία και τα αποτελέσματα δεν σταθμίζονται ως προς τον
          πληθυσμό. <strong>Δεν πρόκειται για αντιπροσωπευτική δημοσκόπηση.</strong>
        </p>
        <div className="border-l-4 border-copper pl-4 space-y-2">
          <h3 className="text-lg font-semibold">Ποιος βλέπει την ψήφο μου;</h3>
          <p>
            Αν επιλέξετε δημόσια ψήφο όπου υπάρχει αυτή η δυνατότητα, το προφίλ σας εμφανίζεται
            δίπλα στην επιλογή σας. Με ανώνυμη εμφάνιση, οι άλλοι χρήστες δεν βλέπουν το προφίλ
            σας δίπλα στην ψήφο.
          </p>
          <p>
            Ακόμη και με ανώνυμη εμφάνιση, όταν ψηφίζετε ως συνδεδεμένος χρήστης, η εφαρμογή
            αποθηκεύει την επιλογή σας μαζί με το αναγνωριστικό του λογαριασμού σας και τη
            διεύθυνση IP. Όπου επιτρέπεται η συμμετοχή επισκεπτών, η εφαρμογή καταγράφει
            την επιλογή, τη διεύθυνση IP, στοιχεία του προγράμματος περιήγησης και, εφόσον
            υπάρχει, το αναγνωριστικό συνεδρίας για τον έλεγχο πολλαπλών ψήφων.
          </p>
        </div>
      </section>

      <section className="space-y-3">
        <h2 id="reading-section-4" className={heading}>Ποιος διαχειρίζεται το περιεχόμενο</h2>
        <p>
          Τα μέλη συμμετέχουν σε ψηφοφορίες και συζητήσεις. Οι συντάκτες γράφουν και
          επεξεργάζονται άρθρα, οι συντονιστές ελέγχουν δημοσιεύσεις και οι διαχειριστές
          αναθέτουν δικαιώματα. Δείτε τους <Link className={link} href="/platform/roles">ρόλους της πλατφόρμας</Link>{' '}
          και τους <Link className={link} href="/rules">κανόνες της κοινότητας</Link>.
        </p>
        <p>Αν διαφωνείτε με μια απόφαση συντονισμού, μπορείτε να ζητήσετε επανεξέταση στέλνοντας τον σύνδεσμο και μια σύντομη εξήγηση.</p>
      </section>

      <section className="space-y-3">
        <h2 id="reading-section-5" className={heading}>Χρηματοδότηση και έξοδα</h2>
        <p>
          Η Απόφαση στηρίζεται σε εθελοντική εργασία και συνεισφορές της κοινότητας.
          Τα λειτουργικά έξοδα περιλαμβάνουν τη φιλοξενία, το όνομα χώρου και τις υπηρεσίες
          ηλεκτρονικού ταχυδρομείου. Δεν πουλάμε δεδομένα χρηστών ή διαφημιστικό χώρο και
          δεν δεχόμαστε χρηματοδότηση από κόμματα ή πολιτικές οργανώσεις.
        </p>
        <p>
          Δείτε τα <Link className={link} href="/platform/cost">οικονομικά στοιχεία</Link> και
          τους <Link className={link} href="/contribute">τρόπους συνεισφοράς</Link>.
        </p>
      </section>

      <section className="space-y-3">
        <h2 id="reading-section-6" className={heading}>Ανοιχτός κώδικας</h2>
        <p>
          Στο <a className={link} href={repository}>αποθετήριο της Απόφασης στο GitHub</a> μπορείτε
          να διαβάσετε τον κώδικα, να δείτε το ιστορικό αλλαγών και να προτείνετε βελτιώσεις.
        </p>
      </section>

      <section className="space-y-3">
        <h2 id="reading-section-7" className={heading}>Προστασία λογαριασμών</h2>
        <p>
          Η εφαρμογή αποθηκεύει τους κωδικούς πρόσβασης σε μορφή κατακερματισμού με bcrypt.
          Ο διακομιστής ελέγχει τα δικαιώματα πρόσβασης και περιορίζει τις επανειλημμένες
          προσπάθειες σύνδεσης. Δείτε αναλυτικά τα{' '}
          <Link className={link} href="/platform/security">μέτρα ασφαλείας</Link>.
        </p>
      </section>

      <section className="space-y-3">
        <h2 id="reading-section-8" className={heading}>Αρχεία καταγραφής</h2>
        <p>
          Η ομάδα διαχείρισης χρησιμοποιεί αρχεία καταγραφής αιτημάτων και σφαλμάτων
          για να εντοπίζει τεχνικά προβλήματα. Δεν δημοσιεύουμε ιστορικό ενεργειών ανά χρήστη
          ή περιοδική έκθεση για αποφάσεις συντονισμού και νομικά αιτήματα.
        </p>
      </section>

      <section className="space-y-3 border-t border-brand-border pt-6">
        <h2 id="reading-section-9" className={heading}>Διορθώσεις και αναφορές</h2>
        <p>
          Για διορθώσεις, επανεξέταση αποφάσεων ή ερωτήσεις για τα δεδομένα σας, χρησιμοποιήστε
          τη <Link className={link} href="/contact#contact-form">φόρμα επικοινωνίας</Link>.
          Συμπεριλάβετε τον σύνδεσμο της σχετικής σελίδας και περιγράψτε τι παρατηρήσατε.
        </p>
        <p>
          Για τεχνικά προβλήματα μπορείτε να ανοίξετε μια δημόσια αναφορά
          στο <a className={link} href={`${repository}/issues`}>GitHub</a>.
          Για θέματα ασφαλείας χρησιμοποιήστε μόνο τη φόρμα επικοινωνίας.
          Μην δημοσιεύετε προσωπικά δεδομένα ή λεπτομέρειες ευπαθειών.
        </p>
        <p className="text-sm text-gray-600">Τελευταία ενημέρωση <time dateTime="2026-12-23">23 Δεκεμβρίου 2026</time></p>
      </section>
    </StaticPageLayout>
  );
}
