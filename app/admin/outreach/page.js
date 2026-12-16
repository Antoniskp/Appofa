'use client';

import { useEffect, useState } from 'react';
import ProtectedRoute from '@/components/ProtectedRoute';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminHeader from '@/components/admin/AdminHeader';
import CommunicationNav from '@/components/admin/CommunicationNav';
import { categories, mailLinks, personalize, starters } from '@/components/admin/outreachTemplates';
import { adminAPI } from '@/lib/api/admin';
import { examples } from '@/components/admin/outreachExamples';

const tabs = { contact: 'Επαφές', template: 'Πρότυπα', draft: 'Προσχέδια', history: 'Ιστορικό', reminders: 'Υπενθυμίσεις' };
const labels = { draft: 'Πρόχειρο', ready: 'Εγκεκριμένο', sent: 'Εστάλη', replied: 'Απάντησε' };
const blank = { name: '', email: '', category: 'municipality', language: 'el', subject: '', body: '', status: 'draft' };
const field = 'mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-blue-400';
const button = 'rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50';
const primary = 'rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50';

function Directory({ select }) {
  const [results, setResults] = useState([]);
  const [query, setQuery] = useState('');
  useEffect(() => {
    let active = true;
    if (query.trim().length < 2) return;
    const timer = setTimeout(async () => {
      try {
        const { data } = await adminAPI.outreachSearch(query);
        if (active) setResults(data);
      } catch {
        if (active) setResults(null);
      }
    }, 350);
    return () => { active = false; clearTimeout(timer); };
  }, [query]);
  return (
    <div className="rounded-lg bg-blue-50 p-3">
      <label>Αναζήτηση στον κατάλογο Appofasi
        <input type="search" className={field} placeholder="Κόμμα, οργανισμός, δήμος ή πρόσωπο" value={query}
          onChange={e => { setResults([]); setQuery(e.target.value); }} />
      </label>
      <div className="max-h-44 overflow-y-auto">
        {results ? results.map((item, i) => (
          <button type="button" className="block w-full p-2 text-left hover:bg-white" key={i}
            onClick={() => { select({ ...item, email: item.email || '' }); setQuery(''); setResults([]); }}>
            {item.name} · {categories[item.category]} {item.email}
          </button>
        )) : <p role="alert">Αδυναμία αναζήτησης</p>}
      </div>
    </div>
  );
}

function Workspace() {
  const [rows, setRows] = useState([]);
  const [tab, setTab] = useState('contact');
  const [search, setSearch] = useState('');
  const [record, setRecord] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState(false);
  useEffect(() => {
    if (!dirty) return;
    const warn = event => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  useEffect(() => {
    adminAPI.outreachList().then(({ data }) => setRows(data))
      .catch(() => setMessage('Η φόρτωση απέτυχε. Δοκιμάστε ανανέωση.'))
      .finally(() => setBusy(false));
  }, []);

  const templates = [...rows.filter(r => r.kind === 'template'), ...starters];
  const contacts = rows.filter(r => r.kind === 'contact');
  const drafts = rows.filter(r => r.kind === 'draft');
  const lists = {
    contact: contacts, template: templates, draft: drafts.filter(r => !r.sentAt),
    history: drafts.filter(r => r.sentAt).sort((a, b) => b.sentAt.localeCompare(a.sentAt)),
    reminders: drafts.filter(r => r.followUp).sort((a, b) => a.followUp.localeCompare(b.followUp)),
  };
  const today = new Date().toLocaleDateString('sv-SE');
  const visible = lists[tab].filter(r => [r.name, r.subject, r.email, categories[r.category], labels[r.status]]
    .join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  const isDraft = record?.kind === 'draft';
  const sent = Boolean(record?.sentAt);
  const ready = record?.status === 'ready' && !dirty;
  const sample = record?.kind === 'template' ? personalize(record, 'Appofasi') : record;

  function open(item, section = tab) {
    if (busy || (dirty && !window.confirm('Απόρριψη μη αποθηκευμένων αλλαγών;'))) return;
    setRecord(item ? { ...blank, ...item } : null);
    setDirty(false);
    setPreview(false);
    setMessage('');
    setTab(section);
    if (section !== tab) setSearch('');
  }
  function change(patch) {
    setRecord(prev => ({ ...prev, ...(prev.kind === 'draft' && !prev.sentAt ? { status: 'draft' } : {}), ...patch }));
    setDirty(true);
  }
  function compose(contact) {
    const { name, email, category, id, contactId } = contact;
    const template = templates.find(t => t.category === category && t.language === (contact.language || 'el')) || starters[0];
    open({ kind: 'draft', contactId: contact.kind === 'contact' ? id : contactId,
      name, email, category, ...personalize(template, name) }, 'draft');
  }
  async function save(status) {
    setBusy(true);
    setMessage('');
    try {
      const { data } = await adminAPI.outreachSave({ ...record, status: status || record.status });
      setRows(prev => [data, ...prev.filter(r => r.id !== data.id)]);
      setRecord({ ...blank, ...data });
      setDirty(false);
      if (data.sentAt) setTab('history');
      setMessage('Αποθηκεύτηκε.');
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!window.confirm('Διαγραφή εγγραφής; Τα ξεχωριστά προσχέδια και το ιστορικό διατηρούνται.')) return;
    setBusy(true);
    try {
      await adminAPI.outreachDelete(record);
      setRows(prev => prev.filter(r => r.id !== record.id)
        .map(r => r.contactId === record.id ? { ...r, contactId: null } : r));
      setRecord(null);
      setDirty(false);
      setMessage('Διαγράφηκε.');
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(sample.subject + '\n\n' + sample.body);
      setMessage('Αντιγράφηκε.');
    } catch { setMessage('Επιλέξτε το κείμενο στην προεπισκόπηση για αντιγραφή.'); }
  }

  return (
    <AdminLayout>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <AdminHeader title="Επαφές και προσχέδια" subtitle="Προσωπικά email προς φορείς. Η αποστολή γίνεται από το δικό σας πρόγραμμα email." />
        <CommunicationNav current="outreach" />
        <div className="mb-4 flex flex-wrap gap-2">
          {Object.entries(tabs).map(([key, title]) => (
            <button key={key} disabled={busy} aria-pressed={tab === key} className={tab === key ? primary : button}
              onClick={() => open(null, key)}>{title} · {lists[key].length}</button>
          ))}
        </div>
        <div className="grid gap-5 lg:grid-cols-[minmax(280px,2fr)_3fr]">
          <section className="min-w-0">
            <div className="flex items-center gap-2">
              <input aria-label="Αναζήτηση" className={field + ' min-w-0'} type="search" placeholder="Αναζήτηση" value={search} onChange={e => setSearch(e.target.value)} />
              {['contact', 'template', 'draft'].includes(tab) && (
                <button disabled={busy} className={primary + ' whitespace-nowrap'} onClick={() => open({ kind: tab })}>
                  + {{ contact: 'Επαφή', template: 'Πρότυπο', draft: 'Προσχέδιο' }[tab]}
                </button>
              )}
            </div>
            <div className="mt-3 max-h-80 divide-y overflow-auto rounded-xl border border-gray-200 lg:max-h-[65vh]">
              {visible.map((r, i) => (
                <button key={r.id || 'starter' + i} disabled={busy} onClick={() => open(r)}
                  className={'block w-full break-words p-3 text-left text-sm hover:bg-blue-50 ' + (r.id && r.id === record?.id ? 'bg-blue-50' : 'bg-white')}>
                  <strong>{r.name}</strong> · {categories[r.category]}
                  <span className="block text-gray-600">{r.kind === 'contact' ? r.email : r.subject}</span>
                  {r.kind === 'template' && <span>{r.language.toUpperCase()} · {r.id ? 'Αποθηκευμένο' : 'Βασικό'}</span>}
                  {r.kind === 'draft' && <span className="text-blue-700">{labels[r.status]} {r.sentAt && new Date(r.sentAt).toLocaleDateString('el-GR')}</span>}
                  {r.followUp && <span className={r.followUp <= today ? 'font-bold text-amber-800' : ''}> · Υπενθύμιση {r.followUp}</span>}
                </button>
              ))}
              {!visible.length && <p className="p-5 text-sm text-gray-500">{busy ? 'Φόρτωση…' : 'Δεν υπάρχουν εγγραφές.'}</p>}
            </div>
          </section>
          <section className="min-w-0 rounded-xl border border-gray-200 bg-white p-5 text-sm shadow-sm">
            <p role="status" className="mb-2 font-medium text-blue-800">{message}</p>
            {!record ? <>
              <p>Επιλέξτε μια εγγραφή{tab === 'contact' && ' ή προσθέστε επαφή για να ξεκινήσετε με ένα έτοιμο πρότυπο'}.</p>
              {['contact', 'draft'].includes(tab) && (
                <div className="mt-6">
                  <h2 className="text-lg font-semibold">Προτεινόμενα προσχέδια · Δεκέμβριος 2026</h2>
                  <p className="my-2 text-gray-600">Ελέγξτε τις ημερομηνίες και τα στοιχεία πριν από την αποστολή. Για την Πέλλα χρειάζεται διεύθυνση επικοινωνίας.</p>
                  {examples.map(item => (
                    <button key={item.name} disabled={busy} className="block w-full border-t py-3 text-left hover:bg-blue-50" onClick={() => open(item, 'draft')}>
                      <strong className="text-blue-700">{item.name}</strong>
                      <span className="block">{item.subject}</span>
                    </button>
                  ))}
                </div>
              )}
            </> : (
              <form onSubmit={e => { e.preventDefault(); save(); }}>
                <fieldset disabled={busy} className="min-w-0 space-y-4">
                  <h2 className="text-lg font-semibold">{tabs[record.kind]} {dirty && '· Μη αποθηκευμένες αλλαγές'}</h2>
                  {record.kind === 'contact' && !record.id && <Directory select={change} />}
                  <fieldset disabled={sent} className="min-w-0 space-y-3">
                    {isDraft && !sent && (
                      <label className="block">Από επαφές
                        <select className={field} value={record.contactId || ''} onChange={e => {
                          const c = contacts.find(item => item.id === Number(e.target.value));
                          if (!c) return change({ contactId: null });
                          if (record.body && !window.confirm('Αντικατάσταση παραλήπτη και κειμένου με το αντίστοιχο πρότυπο;')) return;
                          const template = templates.find(t => t.category === c.category && t.language === record.language);
                          change({ contactId: c.id, name: c.name, email: c.email, category: c.category,
                            ...personalize(template || starters[0], c.name) });
                        }}>
                          <option value="">Χειροκίνητη εισαγωγή</option>
                          {contacts.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                      </label>
                    )}
                    <label className="block">{record.kind === 'template' ? 'Όνομα προτύπου' : 'Όνομα παραλήπτη'}
                      <input className={field} required maxLength={255} value={record.name} onChange={e => {
                        const name = e.target.value;
                        const patch = { name };
                        if (isDraft && record.name && record.subject.endsWith(' · ' + record.name)) {
                          patch.subject = record.subject.slice(0, -record.name.length) + name;
                        }
                        change(patch);
                      }} />
                    </label>
                    <label className="block">Κατηγορία
                      <select className={field} value={record.category} onChange={e => change({ category: e.target.value })}>
                        {Object.entries(categories).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
                      </select>
                    </label>
                    {record.kind !== 'template' && <label className="block">Email
                      <input className={field} type="email" maxLength={255} value={record.email} onChange={e => change({ email: e.target.value })} />
                    </label>}
                    {isDraft && !sent && <label className="block">Εφαρμογή προτύπου
                      <select className={field} value="" disabled={!record.name} onChange={e => {
                        if (record.body && !window.confirm('Αντικατάσταση τίτλου και κειμένου;')) return;
                        change(personalize(templates[e.target.value], record.name));
                      }}>
                        <option value="" disabled>Επιλέξτε πρότυπο</option>
                        {templates.map((t, i) => <option key={i} value={i}>{t.name} · {t.language.toUpperCase()}</option>)}
                      </select>
                    </label>}
                    {record.kind !== 'contact' && <>
                      <label className="block">Γλώσσα
                        <select className={field} value={record.language} onChange={e => change({ language: e.target.value })}>
                          <option value="el">Ελληνικά</option><option value="en">English</option>
                        </select>
                      </label>
                      {record.kind === 'template' && <p>Χρησιμοποιήστε το {'{{name}}'} για το όνομα του παραλήπτη. Τα βασικά πρότυπα αποθηκεύονται ως αντίγραφα.</p>}
                      <label className="block">Θέμα
                        <input required className={field} maxLength={200} value={record.subject} onChange={e => change({ subject: e.target.value })} />
                      </label>
                      <label className="block">Κείμενο
                        <textarea required rows={9} className={field} maxLength={10000} value={record.body} onChange={e => change({ body: e.target.value })} />
                      </label>
                    </>}
                  </fieldset>
                  {isDraft && <label className="block">Υπενθύμιση στον πίνακα
                    <input type="date" className={field} value={record.followUp || ''} onChange={e => change({ followUp: e.target.value })} />
                  </label>}
                  {record.kind !== 'contact' && <>
                    <button className={button} type="button" onClick={() => setPreview(!preview)}>Προεπισκόπηση</button>
                    {preview && <article className="whitespace-pre-wrap break-words rounded-lg bg-gray-50 p-4"><strong>{sample.subject}</strong><p className="mt-3">{sample.body}</p></article>}
                  </>}
                  <div className="flex flex-wrap gap-2">
                    <button className={primary} type="submit">Αποθήκευση</button>
                    {record.kind === 'contact' && record.id && !dirty && <button className={button} type="button" onClick={() => compose(record)}>Νέο προσχέδιο</button>}
                    {isDraft && !sent && !ready && <button className={button} disabled={!record.email || !record.name || !record.subject || !record.body} type="button"
                      onClick={() => { if (window.confirm('Έγκριση για χειροκίνητη αποστολή;')) save('ready'); }}>Έγκριση</button>}
                    {record.kind !== 'contact' && <button className={button} type="button" onClick={copy}>Αντιγραφή</button>}
                    {sent && record.status === 'sent' && <button className={button} type="button" onClick={() => save('replied')}>Καταγραφή απάντησης</button>}
                    {sent && <button className={button} type="button" onClick={() => compose(record)}>Νέο προσχέδιο</button>}
                    {record.id && <button className="px-2 text-red-700" type="button" onClick={remove}>Διαγραφή</button>}
                  </div>
                  {ready && <div className="space-y-3 rounded-xl bg-blue-50 p-4">
                    <p>Ανοίξτε το email και ελέγξτε το κείμενο πριν την αποστολή. Για μεγάλα μηνύματα χρησιμοποιήστε αντιγραφή.</p>
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(mailLinks(record)).map(([label, href]) => (
                        <a key={label} href={href} target="_blank" rel="noreferrer" className={button}>{label} ↗</a>
                      ))}
                    </div>
                    <button type="button" className={primary} onClick={() => {
                      if (window.confirm('Έχετε ήδη στείλει το email; Θα καταγραφεί στο ιστορικό.')) save('sent');
                    }}>Καταγραφή αποστολής</button>
                  </div>}
                </fieldset>
              </form>
            )}
          </section>
        </div>
      </div>
    </AdminLayout>
  );
}

export default function OutreachPage() {
  return <ProtectedRoute allowedRoles={['admin']}><Workspace /></ProtectedRoute>;
}
