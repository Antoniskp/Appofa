'use client';

import { useState } from 'react';
import { HomeIcon, IdentificationIcon, LockClosedIcon } from '@heroicons/react/24/outline';
import { useAuth } from '@/lib/auth-context';
import { authAPI } from '@/lib/api';
import { useAsyncData } from '@/hooks/useAsyncData';
import LocationSelector from '@/components/ui/LocationSelector';
import Card from '@/components/ui/Card';

const statusText = {
  declared: 'Αυτοδήλωση',
  pending: 'Σε αναμονή ελέγχου',
  confirmed: 'Επιβεβαίωση από την κοινότητα',
  rejected: 'Το αίτημα απορρίφθηκε',
  revoked: 'Η επιβεβαίωση ανακλήθηκε',
};
const primary = 'rounded-lg bg-blue-700 px-4 py-2.5 font-semibold text-white hover:bg-blue-800 disabled:opacity-50';
const secondary = 'py-2 font-semibold text-blue-700 underline-offset-4 hover:underline disabled:opacity-50';
const town = row => row.municipality.name_local || row.municipality.name;

function Declaration({ kind, rows, submit, busy }) {
  const voter = kind === 'voter';
  const Icon = voter ? IdentificationIcon : HomeIcon;
  const current = rows.find(row => row.kind === kind && row.slot === 'current');
  const change = rows.find(row => row.kind === kind && row.slot === 'change');
  const [editing, setEditing] = useState(!current);
  const [locationId, setLocation] = useState(null);
  const [accepted, setAccepted] = useState(false);
  const transfer = voter && current;
  const target = change || current;
  const act = action => submit({ kind, action, id: target.id });

  return <section className="space-y-3 rounded-xl border border-gray-200 p-4 text-sm leading-6">
    <h3 className="flex items-center gap-2 text-base font-semibold">
      <Icon className="h-5 w-5 text-blue-700" />
      {voter ? 'Δήμος ψηφοφορίας' : 'Δήμος κατοικίας'}
    </h3>
    {current && <div>
      <p className="flex items-center gap-2 text-lg font-bold">
        {town(current)} {voter && <LockClosedIcon aria-label="Κλειδωμένος δήμος" className="h-4 w-4" />}
      </p>
      <p className={current.status === 'confirmed' ? 'font-semibold text-emerald-800' : 'text-gray-600'}>
        {statusText[current.status]} · {new Date(current.revokedAt || current.reviewedAt || current.requestedAt || current.declaredAt).toLocaleDateString('el-GR')}
      </p>
    </div>}
    {voter && current?.status === 'confirmed' && <label className="flex items-start gap-2">
      <input type="checkbox" className="mt-1" checked={Boolean(current.candidateOptIn)} disabled={busy}
        onChange={event => submit({ kind, action: 'candidacy', id: current.id, enabled: event.target.checked })} />
      Θέλω να εμφανίζομαι ως υποψήφιος στις εκλογές της πλατφόρμας για τον δήμο ψήφου και τις ευρύτερες περιοχές του.
      Το όνομα και το προφίλ μου θα εμφανίζονται στις λίστες και στα αποτελέσματα σύμφωνα με την ορατότητα του προφίλ μου.
    </label>}
    {change && <p className="rounded-lg bg-amber-50 p-3 text-amber-950">
      Αίτημα αλλαγής σε <strong>{town(change)}</strong> · {statusText[change.status]}. Μέχρι την έγκριση ισχύει η προηγούμενη δήλωση.
    </p>}
    {target?.status === 'pending' && <p className="text-gray-600">
      {voter ? 'Ο συντονιστής χρειάζεται να ελέγξει στοιχεία εγγραφής στους εκλογικούς καταλόγους.' : 'Ο συντονιστής μπορεί να επιβεβαιώσει την κατοικία με προσωπική γνώση ή έλεγχο στοιχείων.'} Δεν χρειάζεται να ανεβάσεις έγγραφα εδώ.
    </p>}
    {editing ? <>
      <LocationSelector id={'declaration-' + kind} filterType="municipality" searchOnServer allowClear={false}
        allowedTypes={['municipality']} value={locationId} onChange={id => { setLocation(id); setAccepted(false); }}
        placeholder="Επίλεξε δήμο" labels={{ search: 'Αναζήτηση δήμου', empty: 'Δεν βρέθηκε δήμος', loading: 'Αναζήτηση…', types: { municipality: 'Δήμοι' } }} />
      <p className="text-gray-600">{transfer
        ? 'Η αλλαγή θα σταλεί για έλεγχο στον νέο δήμο.'
        : voter ? 'Ο δήμος κλειδώνει με τη δήλωση. Κάθε αλλαγή χρειάζεται έγκριση.'
          : current ? 'Η νέα δήλωση αντικαθιστά την προηγούμενη και χρειάζεται νέο έλεγχο.' : 'Δήλωσε τον δήμο όπου κατοικείς μόνιμα.'}</p>
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-1.5" disabled={!locationId} checked={accepted} onChange={e => setAccepted(e.target.checked)} />
        {voter ? 'Δηλώνω ότι είμαι εγγεγραμμένος/η στους εκλογικούς καταλόγους του επιλεγμένου δήμου.' : 'Δηλώνω ότι κατοικώ μόνιμα στον επιλεγμένο δήμο.'}
      </label>
      <div className="flex flex-wrap gap-4">
        <button type="button" className={primary} disabled={busy || !accepted || !locationId || locationId === current?.municipality.id}
          onClick={() => submit({ kind, action: 'declare', id: current?.id ?? null, locationId, accepted })}>
          {transfer ? 'Υποβολή αιτήματος αλλαγής' : voter ? 'Δήλωση και κλείδωμα' : 'Δήλωση κατοικίας'}
        </button>
        {current && <button type="button" className={secondary} disabled={busy} onClick={() => { setEditing(false); setAccepted(false); setLocation(null); }}>Ακύρωση</button>}
      </div>
    </> : <div className="flex flex-wrap gap-x-5 gap-y-2">
      {['declared', 'rejected', 'revoked'].includes(target.status) &&
        <button type="button" className={primary} disabled={busy} onClick={() => act('request')}>
          {target.status === 'declared' ? 'Ζήτησε επιβεβαίωση' : 'Ζήτησε επανέλεγχο'}
        </button>}
      {(change || target.status === 'pending') &&
        <button type="button" className={secondary} disabled={busy} onClick={() => act('cancel')}>Ακύρωση αιτήματος</button>}
      {!change && !(voter && current.status === 'pending') && <button type="button" className={secondary} disabled={busy} onClick={() => setEditing(true)}>
        {voter ? 'Αίτημα αλλαγής δήμου' : 'Αλλαγή κατοικίας'}
      </button>}
    </div>}
  </section>;
}

function Records() {
  const { refreshUser } = useAuth();
  const { data, setData, loading, error, refetch } = useAsyncData(async () => (await authAPI.getDeclarations()).data, []);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function submit(body) {
    setBusy(true);
    setMessage('');
    try {
      const result = await authAPI.submitDeclaration(body);
      setData(result.data);
      if (body.kind === 'voter') await refreshUser?.();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }
  return <Card>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-semibold">Οι δηλώσεις μου</h2>
      <button type="button" disabled={loading || busy} className={secondary} onClick={() => { setMessage(''); refetch(); }}>Ανανέωση</button>
    </div>
    <p className="mb-4 text-sm leading-6 text-gray-600">Οι δύο δηλώσεις είναι ιδιωτικές και ανεξάρτητες από την περιοχή του προφίλ σου. Αποθηκεύονται αμέσως με το δικό τους κουμπί. Οι τοπικές ψηφοφορίες μπορούν να ζητούν δήλωση ή επιβεβαίωση για συγκεκριμένη ιδιότητα. Με το αίτημα ελέγχου, το όνομά σου και η συγκεκριμένη δήλωση γίνονται ορατά στους αρμόδιους συντονιστές και διαχειριστές.</p>
    {loading && <p role="status">Φόρτωση δηλώσεων…</p>}
    {(error || message) && <p role="alert" className="mb-3 text-red-700">{error || message}</p>}
    {data && <div className="space-y-4">
      {['resident', 'voter'].map(kind => <Declaration key={kind + data.filter(row => row.kind === kind).map(row => row.id + row.status).join('-')}
        kind={kind} rows={data} busy={busy || loading} submit={submit} />)}
    </div>}
  </Card>;
}

export default function MunicipalDeclarations() {
  const { user } = useAuth();
  return user ? <Records key={user.id} /> : null;
}
