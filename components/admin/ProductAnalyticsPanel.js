const fmt = value => Number(value || 0).toLocaleString('el-GR');
const rate = (n, d) => d ? (Math.round(n / d * 1000) / 10).toLocaleString('el-GR') + '%' : '—';

function CohortCell({ row }) {
  if (!row || !row.eligible) return <span className="text-gray-500">— (0 ώριμες)</span>;
  return <>{fmt(row.returned)} / {fmt(row.eligible)} ({rate(row.returned, row.eligible)})</>;
}

function Stat({ label, value }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
      <div className="text-xs text-gray-600">{label}</div>
      <div className="mt-1 text-xl font-bold tabular-nums">{value == null ? '—' : fmt(value)}</div>
    </div>
  );
}

export default function ProductAnalyticsPanel({ data }) {
  if (!data || data.unavailable) return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <h2 className="font-semibold">Πραγματική συμμετοχή και επιστροφή χρηστών</h2>
      <p className="text-sm text-gray-600 mt-2">Τα προαιρετικά analytics δεν είναι διαθέσιμα ακόμη. Δεν υπολογίζουμε επισκέπτες ή ποσοστά επιστροφής από παλιές διευθύνσεις IP.</p>
    </section>
  );
  const measured = !!data.coverage?.firstObservedAt;
  const { browsers, accounts, browserRetention, accountRetention, funnel, participation } = data;
  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm space-y-4">
      <div>
        <h2 className="font-semibold">Πραγματική συμμετοχή και επιστροφή χρηστών</h2>
        <p className="text-xs text-gray-500 mt-1">
          Ολόκληρη η πλατφόρμα · τελευταία {data.periodDays} ημέρες για ενεργούς χρήστες και συμμετοχή.
          Τα φίλτρα χώρας/επισκεψιμότητας αφορούν μόνο τα αρχεία Geo· η απόκρυψη της δικής σας δραστηριότητας εφαρμόζεται και εδώ.
        </p>
      </div>
      <div className="rounded-lg bg-blue-50 text-blue-950 p-3 text-sm space-y-1">
        <p>Μόνο επισκέψεις με νέα ρητή συγκατάθεση: τυχαίο αναγνωριστικό browser και, όταν υπάρχει, επαληθευμένος λογαριασμός. Δεν είναι μοναδικοί άνθρωποι: διαφορετικές συσκευές, κοινόχρηστοι browsers ή όσοι δεν συναινούν δεν μπορούν να ταυτιστούν.</p>
        <p>
          {measured ? <>Πρώτη διαθέσιμη παρατήρηση: {new Date(data.coverage.firstObservedAt).toLocaleDateString('el-GR')} · {fmt(data.coverage.measuredPageEvents)} καταγεγραμμένες προαιρετικές προβολές στην περίοδο.</> : 'Δεν υπάρχουν ακόμη δεδομένα με συγκατάθεση. Η μέτρηση ξεκινά από την ενεργοποίηση, όχι από παλιά logs.'}
        </p>
        <p>Τα αναγνωρισμένα ρομπότ και το τεκμηριωμένο ύποπτο δίκτυο εξαιρούνται κατά την καταγραφή· μη αναγνωρισμένος αυτοματισμός μπορεί να παραμένει.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Ενεργοί browsers (με συγκατάθεση)" value={measured ? browsers.active : null} />
        <Stat label="Συνεδρίες που ξεκίνησαν (κενό ≥30 λεπτών)" value={measured ? browsers.sessions : null} />
        <Stat label="Browsers που παρατηρήθηκαν πρώτη φορά" value={measured ? browsers.firstObserved : null} />
        <Stat label="Browsers που είχαν παρατηρηθεί παλαιότερα" value={measured ? browsers.returning : null} />
        <Stat label="Ενεργοί συνδεδεμένοι λογαριασμοί με συγκατάθεση" value={measured ? accounts.active : null} />
        <Stat label="Λογαριασμοί πρώτης παρατήρησης" value={measured ? accounts.firstObserved : null} />
        <Stat label="Λογαριασμοί με προηγούμενη παρατήρηση" value={measured ? accounts.returning : null} />
      </div>
      <div className="space-y-2">
        <h3 className="font-semibold">Επιστροφή μετά την πρώτη παρατήρηση (D1 / D7 / D30)</h3>
        <p className="text-xs text-gray-500">Κοόρτες των τελευταίων {data.cohortDays} ημερών: επιστροφή ακριβώς την αντίστοιχη ημέρα (UTC). Περιλαμβάνονται μόνο όσοι είχαν πλήρη χρόνο παρατήρησης. Παρονομαστής και αριθμητής εμφανίζονται ξεχωριστά.</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="border-b border-gray-200"><tr>
              <th className="py-2">Ημέρα</th><th className="py-2">Browsers</th><th className="py-2">Συνδεδεμένοι λογαριασμοί</th>
            </tr></thead>
            <tbody>{browserRetention.map((row, i) => <tr key={row.days} className="border-b border-gray-100">
              <td className="py-2 font-medium">D{row.days}</td>
              <td className="py-2"><CohortCell row={row} /></td>
              <td className="py-2"><CohortCell row={accountRetention[i]} /></td>
            </tr>)}</tbody>
          </table>
        </div>
      </div>
      <div className="space-y-2">
        <h3 className="font-semibold">Επίσκεψη → εγγραφή → πρώτη ψήφος</h3>
        <p className="text-xs text-gray-500">Μόνο αρχικά ανώνυμοι browsers με συγκατάθεση και πλήρες παράθυρο {funnel.windowDays} ημερών. Εγγραφή = νέος λογαριασμός που δημιουργήθηκε μετά την πρώτη επίσκεψη και εμφανίστηκε συνδεδεμένος στον ίδιο browser. Η σύνδεση ήδη υπάρχοντος λογαριασμού δεν προσμετράται ως εγγραφή.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="Ώριμες αρχικές ανώνυμες επισκέψεις (browsers)" value={funnel.eligibleBrowsers || null} />
          <Stat label={'Συσχετισμένες νέες εγγραφές · ' + rate(funnel.registered, funnel.eligibleBrowsers)} value={funnel.eligibleBrowsers ? funnel.registered : null} />
          <Stat label={'Πρώτη καταγεγραμμένη ψήφος μετά την εγγραφή · ' + rate(funnel.firstVoters, funnel.registered)} value={funnel.eligibleBrowsers ? funnel.firstVoters : null} />
        </div>
        {funnel.ambiguousBrowsers > 0 && <p className="text-xs text-gray-500">Κοινόχρηστοι browsers με περισσότερους από έναν λογαριασμό: {fmt(funnel.ambiguousBrowsers)}. Δεν αποδίδεται εγγραφή σε αυτούς.</p>}
        <p className="text-xs text-gray-500">Συντηρητική συσχέτιση· όχι απόδειξη της συσκευής ή της αιτίας εγγραφής. Οι διαγραμμένες ψήφοι δεν ανακατασκευάζονται.</p>
      </div>
      <div className="space-y-2 border-t border-gray-200 pt-4">
        <h3 className="font-semibold">Συμμετοχή λογαριασμών με προαιρετικές μετρήσεις</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="Νέοι λογαριασμοί στην περίοδο" value={participation.registeredAccounts} />
          <Stat label="Πρώτη παρατηρούμενη ψήφος στην περίοδο" value={participation.firstTimeVoters} />
          <Stat label="Επανερχόμενοι ψηφοφόροι στην περίοδο" value={participation.returningVoters} />
        </div>
        <p className="text-xs text-gray-500">Υπολογίζονται μόνο ψήφοι από την πρώτη διαθέσιμη επίσκεψη με συγκατάθεση για μετρήσεις. Συγκεντρωτικά στοιχεία από υπαρκτές ψήφους συνδεδεμένων λογαριασμών (δημοσκοπήσεις, ερωτήσεις πολιτών, προτάσεις, έργα, θέσεις, Dream Team, εκλογές, διαγωνισμοί προσώπων και νομικά κείμενα). Όχι ανώνυμες ψήφοι ή επιλογές ψήφου.</p>
      </div>
    </section>
  );
}
