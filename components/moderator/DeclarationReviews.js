'use client';

import { useState } from 'react';
import { authAPI } from '@/lib/api';
import { useAsyncData } from '@/hooks/useAsyncData';

const button = 'rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-gray-50 disabled:opacity-50';
const methods = { personal: 'Προσωπική γνώση κατοικίας', evidence: 'Έλεγχος στοιχείων' };
const date = value => new Date(value).toLocaleDateString('el-GR');

function Review({ row, admin, busy, decide }) {
  const [method, setMethod] = useState('');
  const { applicant, municipality } = row;
  const voter = row.kind === 'voter';
  const name = [applicant.firstNameNative, applicant.lastNameNative].filter(Boolean).join(' ');
  return <article className="space-y-2 border-t border-gray-200 py-4 text-sm">
    <h3 className="font-semibold">{name} @{applicant.username || applicant.id} · {municipality.name_local || municipality.name}</h3>
    <p>{voter ? 'Ψηφοφόρος' : 'Κάτοικος'} {row.slot === 'change' && '· Αλλαγή δήμου'} · Αίτημα {date(row.requestedAt)}</p>
    {row.status === 'pending' ? <>
      <p className="text-gray-600">{voter
        ? 'Έλεγξε στοιχεία εγγραφής στους εκλογικούς καταλόγους του δήμου. Η κατοικία ή η προσωπική γνωριμία δεν αρκούν.'
        : 'Επιβεβαίωσε τη μόνιμη κατοικία από προσωπική γνώση ή με έλεγχο στοιχείων.'} Μην κρατάς αντίγραφα εγγράφων.</p>
      <div className="flex flex-wrap gap-2">
        <select aria-label="Μέθοδος επιβεβαίωσης" className="max-w-full rounded-lg border border-gray-300 p-2" disabled={busy}
          value={method} onChange={event => setMethod(event.target.value)}>
          <option value="">Μέθοδος επιβεβαίωσης</option>
          {!voter && <option value="personal">{methods.personal}</option>}
          <option value="evidence">{voter ? 'Έλεγξα την εκλογική εγγραφή' : methods.evidence}</option>
        </select>
        <button type="button" className="rounded-lg bg-emerald-800 px-3 py-2 font-semibold text-white disabled:opacity-50"
          disabled={busy || !method} onClick={() => decide(row.id, 'approve', method)}>Έγκριση</button>
        <button type="button" className={button} disabled={busy} onClick={() => decide(row.id, 'reject')}>Απόρριψη</button>
      </div>
    </> : <>
      <p>{row.status === 'rejected' ? 'Απόρριψη' : 'Έγκριση · ' + methods[row.method]} · {date(row.reviewedAt)} · Ελεγκτής #{row.reviewerId || '—'}</p>
      {row.revokedAt && <p>Ανάκληση · {date(row.revokedAt)} · Διαχειριστής #{row.revokedBy || '—'}</p>}
      {row.archivedAt && <p>Στο αρχείο · {date(row.archivedAt)}</p>}
      {admin && row.status === 'confirmed' && row.slot === 'current' &&
        <button type="button" className={button} disabled={busy} onClick={() => decide(row.id, 'revoke')}>Ανάκληση επιβεβαίωσης</button>}
    </>}
  </article>;
}

export default function DeclarationReviews({ admin }) {
  const [view, setView] = useState('pending');
  const [offset, setOffset] = useState(0);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const { data, loading, error, refetch } = useAsyncData(async () =>
    (await authAPI.getDeclarationReviews({ view, offset })).data, [view, offset]);
  async function decide(id, action, method) {
    if (action !== 'approve' && !window.confirm(action === 'reject' ? 'Απόρριψη του αιτήματος;' : 'Ανάκληση της επιβεβαίωσης;')) return;
    setSaving(true);
    setMessage('');
    try {
      await authAPI.reviewDeclaration(id, { action, method });
      if (offset && data.rows.length === 1) setOffset(offset - 25);
      else await refetch();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setSaving(false);
    }
  }
  return <section id="declarations" className="scroll-mt-24 mb-6 rounded-xl border border-gray-200 bg-white p-5">
    <h2 className="text-lg font-semibold">Επιβεβαίωση κατοίκων και ψηφοφόρων</h2>
    <p className="my-2 text-sm text-gray-600">Κάθε έλεγχος αφορά μόνο την ιδιότητα και τον δήμο που αναγράφονται στο αίτημα. Η επιβεβαίωση γίνεται από την κοινότητα.</p>
    <div className="mb-3 flex flex-wrap gap-2">
      {['pending', 'history'].map(key => <button key={key} type="button" disabled={saving} aria-pressed={key === view}
        className={button + ' aria-pressed:border-blue-700 aria-pressed:text-blue-700'}
        onClick={() => { setView(key); setOffset(0); setMessage(''); }}>
        {key === 'pending' ? 'Αιτήματα' : 'Ιστορικό'}
      </button>)}
      <button type="button" className={button} disabled={saving || loading} onClick={() => { setMessage(''); refetch(); }}>Ανανέωση</button>
    </div>
    {(error || message) && <p role="alert" className="text-red-700">{error || message}</p>}
    {loading ? <p role="status">Φόρτωση…</p> : !error && data && <>
      {!data.rows.length && <p>Δεν υπάρχουν εγγραφές.</p>}
      {data.rows.map(row => <Review key={row.id} row={row} admin={admin} busy={saving} decide={decide} />)}
      {offset > 0 && <button type="button" className={button} disabled={saving} onClick={() => setOffset(offset - 25)}>Προηγούμενα</button>}
      {offset + 25 < data.count && <button type="button" className={button} disabled={saving} onClick={() => setOffset(offset + 25)}>Επόμενα</button>}
    </>}
  </section>;
}
