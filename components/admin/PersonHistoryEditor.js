import groups from '@/src/data/personRoles.json';

const kinds = { role: 'Ιδιότητα', education: 'Εκπαίδευση', activity: 'Δραστηριότητα', statement: 'Δήλωση' };
const input = 'mt-1 block w-full min-w-0 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900';

export default function PersonHistoryEditor({ value, onChange }) {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <section className="space-y-4 rounded-xl border border-gray-200 bg-white p-5">
      <h2 className="font-semibold">Δημόσιες ιδιότητες & χρονολόγιο</h2>
      <p className="text-sm text-gray-600">Καταγράψτε κάθε θητεία ξεχωριστά. Οι εγγραφές και οι πηγές εμφανίζονται δημόσια. Αφήστε τη λήξη κενή μόνο για ενεργές ιδιότητες.</p>
      {value.map((entry, index) => {
        const update = (key, next) => onChange(value.map((item, i) => i === index ? { ...item, [key]: next } : item));
        const field = (key, label, props = {}) => (
          <label className="min-w-0 text-sm">{label}
            <input className={input} value={entry[key] || ''} maxLength={180} onChange={e => update(key, e.target.value)} {...props} />
          </label>
        );
        const isRole = entry.kind === 'role';
        return (
          <fieldset key={index} className="grid min-w-0 gap-3 rounded-xl border p-4 sm:grid-cols-2">
            <legend className="px-2 text-sm font-semibold">Εγγραφή {index + 1}</legend>
            <label className="text-sm">Είδος
              <select className={input} value={entry.kind} onChange={e => update('kind', e.target.value)}>
                {Object.entries(kinds).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
            {isRole && <label className="min-w-0 text-sm">Ιδιότητα
              <select className={input} required value={entry.key || ''} onChange={e => update('key', e.target.value)}>
                <option value="">Επιλέξτε ιδιότητα</option>
                {Object.values(groups).map(group => (
                  <optgroup key={group.label} label={group.label}>
                    {Object.entries(group.roles).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>}
            {field('title', isRole ? 'Πλήρης τίτλος (προαιρετικά)' : 'Τίτλος ή απόσπασμα', { required: !isRole, maxLength: 400 })}
            {field('organization', 'Φορέας, κόμμα, μέσο ή ομάδα')}
            {field('area', 'Περιοχή / εκλογική περιφέρεια')}
            {field('subject', 'Θέμα, ειδίκευση ή άθλημα')}
            {field('start', isRole ? 'Έναρξη (προαιρετικά)' : 'Ημερομηνία', { type: 'date', required: !isRole, max: today })}
            {isRole && field('end', 'Λήξη', { type: 'date', min: entry.start, max: today })}
            {field('source', 'Δημόσια πηγή', { type: 'url', required: true, placeholder: 'https://…', maxLength: 2048, pattern: 'https?://.+' })}
            {field('checked', 'Τελευταίος έλεγχος πηγής', { type: 'date', max: today })}
            <button type="button" className="justify-self-start text-sm text-red-700" onClick={() => onChange(value.filter((_, i) => i !== index))}>Αφαίρεση εγγραφής {index + 1}</button>
          </fieldset>
        );
      })}
      <button type="button" disabled={value.length >= 100} onClick={() => onChange([...value, { kind: 'role' }])}
        className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-700">
        + Προσθήκη εγγραφής
      </button>
    </section>
  );
}
