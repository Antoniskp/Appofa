'use client';

import Link from 'next/link';
import LoginLink from '@/components/ui/LoginLink';

export const INITIATIVE = 'legislative_initiative';
export const initiativeOption = { value: INITIATIVE, label: 'Νομοθετική Πρωτοβουλία Πολιτών' };

export function canConvert(post) {
  return post.type !== INITIATIVE && !post.organizationId && !post.isOfficialPost &&
    post.visibility === 'public' && post.voteRestriction === 'authenticated';
}

export function newDraft() {
  return { impact: '', rationale: '', articles: [{ title: '', text: '' }], laws: [] };
}

export function lawPath({ law, unit }) {
  return '/laws#' + new URLSearchParams({ law, ...(unit ? { unit } : {}) });
}

export function parseLawLink(value) {
  try {
    const url = new URL(value, window.location.origin);
    if (![window.location.origin, 'https://appofasi.gr', 'https://www.appofasi.gr'].includes(url.origin)) return null;
    if (url.pathname !== '/laws' && url.pathname !== '/laws/') return null;
    const params = new URLSearchParams(url.hash.slice(1));
    const law = params.get('law')?.trim();
    const unit = params.get('unit')?.trim() || '';
    if (law && law.length <= 255 && unit.length <= 255) return { law, unit };
  } catch {
    return null;
  }
  return null;
}

export function draftPayload(draft) {
  return { ...draft, laws: draft.laws.map(({ label, href }) => ({ label, ...parseLawLink(href) })) };
}

export function InitiativeNotice() {
  return <p className="text-sm leading-6 text-slate-600">
    Η υποστήριξη στην Απόφαση δεν αποτελεί επίσημη υπογραφή για την εφαρμογή του άρθρου 73 παρ. 6 του Συντάγματος.{' '}
    <Link href="/civic-questions/112" className="font-medium text-blue-700 underline">Πώς λειτουργεί η λαϊκή νομοθετική πρωτοβουλία;</Link>
  </p>;
}

const inputClass = 'mt-1 block w-full rounded-lg border border-slate-300 bg-white p-3 text-sm font-normal';
const actionClass = 'text-sm font-semibold text-blue-700 hover:underline';

export function InitiativeFields({ draft, onChange, editing, converting }) {
  const change = patch => onChange({ ...draft, ...patch });
  const update = (key, index, patch) => change({
    [key]: draft[key].map((item, i) => i === index ? { ...item, ...patch } : item),
  });
  const remove = (key, index) => change({ [key]: draft[key].filter((_, i) => i !== index) });
  return (
    <section className="space-y-5 text-sm font-medium text-slate-800">
      <div className="space-y-2 rounded-xl bg-blue-50 p-4">
        <InitiativeNotice />
        {converting && <p>Η μετατροπή είναι οριστική. Ο σύνδεσμος και η συζήτηση διατηρούνται. Οι προηγούμενες ψήφοι δεν μεταφέρονται στην υποστήριξη.</p>}
        {editing && <p>Αν αλλάξετε τον τίτλο, το πρόβλημα, το κείμενο ή τις παραπομπές, η υποστήριξη θα ξεκινήσει ξανά από το μηδέν.</p>}
      </div>
      {[
        ['impact', 'Τι αλλάζει για τους πολίτες;', 3000],
        ['rationale', 'Αιτιολογική έκθεση', 10000],
      ].map(([key, label, limit]) => (
        <label key={key} className="block">{label} *
          <textarea required minLength={10} maxLength={limit} rows={4} className={inputClass}
            value={draft[key]} onChange={event => change({ [key]: event.target.value })} />
        </label>
      ))}
      <h2 className="text-lg font-semibold">Προτεινόμενο νομοθετικό κείμενο</h2>
      {draft.articles.map((article, i) => (
        <fieldset key={i} className="space-y-3 rounded-xl border border-slate-200 p-4">
          <legend className="px-2 font-semibold text-blue-800">Άρθρο {i + 1}</legend>
          <label className="block">Τίτλος άρθρου *
            <input required maxLength={150} className={inputClass} value={article.title}
              onChange={event => update('articles', i, { title: event.target.value })} />
          </label>
          <label className="block">Κείμενο άρθρου *
            <textarea required minLength={10} maxLength={10000} rows={5} className={inputClass}
              value={article.text} onChange={event => update('articles', i, { text: event.target.value })} />
          </label>
          {draft.articles.length > 1 && <button type="button" className="text-red-700"
            onClick={() => remove('articles', i)}>Αφαίρεση άρθρου {i + 1}</button>}
        </fieldset>
      ))}
      {draft.articles.length < 30 && <button type="button" className={actionClass}
        onClick={() => change({ articles: [...draft.articles, { title: '', text: '' }] })}>+ Προσθήκη άρθρου</button>}
      <div>
        <h2 className="text-lg font-semibold">Σχετική νομοθεσία</h2>
        <p className="font-normal">Ανοίξτε τη <a href="/laws" target="_blank" rel="noopener noreferrer" className={actionClass}>Νομική Βιβλιοθήκη ↗</a> και αντιγράψτε τον σύνδεσμο του νόμου ή του άρθρου.</p>
      </div>
      {draft.laws.map((reference, i) => (
        <fieldset key={i} className="space-y-3 rounded-xl border p-4">
          <legend>Παραπομπή {i + 1}</legend>
          <label className="block">Ονομασία νόμου ή άρθρου *
            <input required maxLength={200} className={inputClass} value={reference.label}
              onChange={event => update('laws', i, { label: event.target.value })} />
          </label>
          <label className="block">Σύνδεσμος Νομικής Βιβλιοθήκης *
            <input required className={inputClass} placeholder="https://appofasi.gr/laws#law=…"
              value={reference.href} onChange={event => update('laws', i, { href: event.target.value })} />
          </label>
          {reference.href && !parseLawLink(reference.href) && <p role="alert" className="text-red-700">Χρησιμοποιήστε σύνδεσμο νόμου από τη Νομική Βιβλιοθήκη της Απόφασης.</p>}
          <button type="button" className="text-red-700" onClick={() => remove('laws', i)}>Αφαίρεση παραπομπής {i + 1}</button>
        </fieldset>
      ))}
      {draft.laws.length < 10 && <button type="button" className={actionClass}
        onClick={() => change({ laws: [...draft.laws, { label: '', href: '' }] })}>+ Προσθήκη παραπομπής</button>}
    </section>
  );
}

export function InitiativeReader({ post, user, busy, onSupport }) {
  const { impact, rationale, articles, laws } = post.legislation;
  const closed = ['implemented', 'rejected'].includes(post.status);
  return (
    <section className="mt-5 space-y-5 break-words text-slate-800">
      <h2 className="font-semibold">Τι αλλάζει για τους πολίτες;</h2>
      <p className="whitespace-pre-wrap">{impact}</p>
      <h2 className="font-semibold">Αιτιολογική έκθεση</h2>
      <p className="whitespace-pre-wrap">{rationale}</p>
      {articles.map((article, i) => (
        <article className="border-t pt-4" key={i}>
          <h3 className="font-semibold text-blue-900">Άρθρο {i + 1} · {article.title}</h3>
          <p className="mt-2 whitespace-pre-wrap leading-7">{article.text}</p>
        </article>
      ))}
      {laws.length > 0 && <div>
        <h2 className="font-semibold">Σχετική νομοθεσία</h2>
        {laws.map((law, i) => <Link key={i} href={lawPath(law)} target="_blank" className="block py-1 text-blue-700 underline">{law.label} ↗</Link>)}
      </div>}
      <div className="space-y-3 rounded-xl border border-blue-100 bg-blue-50 p-4">
        <h2 className="font-semibold">Υποστήριξη στην Απόφαση · {(post.supportCount ?? 0).toLocaleString('el-GR')}</h2>
        <InitiativeNotice />
        {closed && <p>Η πρωτοβουλία έχει κλείσει.</p>}
        {user && (!closed || post.supported) && <button disabled={busy} onClick={onSupport} aria-pressed={Boolean(post.supported)}
          className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-60">
          {post.supported ? 'Απόσυρση υποστήριξης' : 'Υποστηρίζω την πρωτοβουλία'}
        </button>}
        {!user && !closed && <LoginLink className={actionClass}>Συνδεθείτε για να υποστηρίξετε την πρωτοβουλία</LoginLink>}
      </div>
    </section>
  );
}
