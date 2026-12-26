'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { buildAuthPath } from '@/lib/auth-redirect';
import { apiRequest } from '@/lib/api/client';
import { grades, timetable, subjectKey, year } from '@/src/data/curriculum';
import styles from './curriculum.module.css';

const levels = [...new Set(grades.map(item => item.level))];
const choices = { required: 'Υποχρεωτικό', optional: 'Επιλογής', no: 'Όχι', unsure: 'Δεν ξέρω' };
const path = id => '/education/curriculum?grade=' + id;

function Ballot({ name, hours, description, subject, state }) {
  const { data, busy, save, canVote } = state;
  const counts = data?.results[subject] || {};
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const mine = data?.mine[subject];
  const support = (counts.required || 0) + (counts.optional || 0);
  return (
    <div className={styles.row}>
      <div>
        <strong>{name}</strong>
        {hours && <span className={styles.hours}>{hours} {hours === 1 ? 'ώρα' : 'ώρες'}</span>}
        {description && <div>{description}</div>}
        {data && <small>{total ? Math.round(100 * support / total) + '% υπέρ · ' + total + (total === 1 ? ' ψήφος' : ' ψήφοι') : 'Χωρίς ψήφους'}</small>}
      </div>
      <div className={styles.choices} role="group" aria-label={name}>
        {Object.entries(choices).map(([key, label]) => (
          <button type="button" key={key} aria-pressed={mine === key}
            disabled={!canVote || busy || !data}
            onClick={() => save('/vote', 'PUT', { subject, choice: mine === key ? null : key })}>
            {label} {data && <b>{counts[key] || 0}</b>}
          </button>
        ))}
      </div>
    </div>
  );
}

function ProposalForm({ grade, state }) {
  const [message, setMessage] = useState('');
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setMessage('');
    const ok = await state.save('/proposals', 'POST', {
      title: fields.get('title'), description: fields.get('description'),
      grades: [grade.id, ...fields.getAll('grades')],
    });
    if (ok) {
      form.reset();
      setMessage('Η πρόταση δημοσιεύτηκε στις επιλεγμένες τάξεις.');
    }
  }
  return (
    <form onSubmit={submit} className={styles.form}>
      <label>Τίτλος μαθήματος<input name="title" required minLength={2} maxLength={100} /></label>
      <label>Τι θα μάθουν τα παιδιά και γιατί;<textarea name="description" rows={3} required minLength={10} maxLength={600} /></label>
      <details>
        <summary>Προσθήκη και σε άλλες τάξεις</summary>
        {levels.map(level => (
          <fieldset key={level}><legend>{level}</legend>
            {grades.filter(item => item.level === level).map(item => (
              <label key={item.id}><input type="checkbox" name="grades" value={item.id}
                disabled={grade.id === item.id} defaultChecked={grade.id === item.id} /> {item.label}</label>
            ))}
          </fieldset>
        ))}
      </details>
      <button disabled={state.busy}>Δημοσίευση πρότασης</button>
      <span role="status">{message}</span>
    </form>
  );
}

function ClassVote({ grade, canVote, track, setTrack }) {
  const tracks = Object.keys(grade.tracks || {});
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const { groups, hours } = timetable(grade, track);
  const endpoint = '/api/curriculum/' + grade.id;

  useEffect(() => {
    let current = true;
    apiRequest(endpoint, { cache: 'no-store' }).then(response => {
      if (current) setData(response);
    }).catch(() => {
      if (current) setError('Δεν φορτώθηκαν οι ψήφοι και οι προτάσεις.');
    }).finally(() => {
      if (current) setBusy(false);
    });
    return () => { current = false; };
  }, [endpoint, reload]);

  async function save(suffix, method, body) {
    setBusy(true);
    setError('');
    try {
      await apiRequest(endpoint + suffix, { method, body: JSON.stringify(body) });
      setReload(value => value + 1);
      return true;
    } catch (err) {
      setError(err.message || 'Η αποθήκευση απέτυχε.');
      setBusy(false);
      return false;
    }
  }

  const state = { data, busy, save, canVote };
  return (
    <>
      <div className={styles.heading}>
        <h2>{grade.label} · {grade.level}</h2>
        <strong>{hours} διδακτικές ώρες / εβδομάδα</strong>
      </div>
      {tracks.length > 0 && <label>
        {grade.id === 'e2' ? 'Τομέας' : grade.id === 'e3' ? 'Ειδικότητα' : 'Ομάδα προσανατολισμού'}
        <select value={track} onChange={event => setTrack(event.target.value)}>
          {tracks.map(name => <option key={name}>{name}</option>)}
        </select>
      </label>}
      <div className={styles.sources}>
        {grade.note} {grade.common['Θρησκευτικά / Ηθική'] && 'Η Ηθική αφορά μαθητές με απαλλαγή από τα Θρησκευτικά.'}
        <div>Υπουργείο Παιδείας · {grade.sources.map(source => {
          const [issue, date] = source.split('/');
          return <a key={source} href={'https://api.et.gr/apiFEK/2/' + date + '/' + issue + '/pdf'}
            target="_blank" rel="noreferrer">ΦΕΚ Β΄ {source} ↗</a>;
        })}</div>
      </div>
      <h3>Ποια μαθήματα θέλεις σε αυτή την τάξη;</h3>
      <small>Το «υπέρ» περιλαμβάνει υποχρεωτικό και επιλογής επί όλων των ψήφων. Τα αποτελέσματα αφορούν μόνο όσους συμμετείχαν στην Απόφαση.</small>
      {canVote && <small>Άλλαξε την ψήφο σου ή πάτησε ξανά την ίδια επιλογή για ανάκληση.</small>}
      <a href="#proposals">Προτάσεις πολιτών ↓</a>
      {error && <div role="alert" className={styles.error}>{error} <button onClick={() => {
        setError(''); setReload(value => value + 1);
      }}>Ανανέωση</button></div>}
      {!data && !error && <div role="status">Φόρτωση ψήφων…</div>}
      {groups.map(group => <section key={group.title}>
        <h3>{group.title}</h3>
        {Object.entries(group.rows).map(([name, count]) => (
          <Ballot key={name} name={name} hours={count} state={state} subject={subjectKey(grade, track, name)} />
        ))}
      </section>)}
      <section id="proposals">
        <h2>Προτάσεις πολιτών · {grade.label} {grade.level}</h2>
        {data?.proposals.length === 0 && <div>Δεν υπάρχουν ακόμη προτάσεις για την τάξη.</div>}
        {data?.proposals.map(item => <Ballot key={item.id} name={item.title}
          description={item.description} state={state} subject={'proposal:' + item.id} />)}
        {canVote && data && <><h3>Πρότεινε νέο μάθημα</h3><ProposalForm grade={grade} state={state} /></>}
        {!canVote && <small>Για δημοσίευση χρειάζεται σύνδεση με επιβεβαιωμένο email.</small>}
      </section>
    </>
  );
}

export default function Curriculum({ id }) {
  const { user, loading } = useAuth();
  const grade = grades.find(item => item.id === id);
  const [track, setTrack] = useState(Object.keys(grade.tracks || {})[0] || '');
  return (
    <div className={styles.root}>
      <div className={styles.picker}>
        <strong>Ελλάδα · {year} · Ημερήσια σχολεία</strong>
        <nav aria-label="Βαθμίδα">
          {levels.map(level => <Link key={level} aria-current={level === grade.level}
            href={path(grades.find(item => item.level === level).id)} scroll={false}>{level}</Link>)}
        </nav>
        <nav aria-label="Τάξη">
          {grades.filter(item => item.level === grade.level).map(item => (
            <Link key={item.id} aria-current={id === item.id} href={path(item.id)} scroll={false}>{item.label}</Link>
          ))}
        </nav>
      </div>
      {!loading && !user && <div><Link href={buildAuthPath('/login', path(id))}>Συνδέσου</Link> με επιβεβαιωμένο email για να ψηφίσεις ή να προτείνεις μάθημα.</div>}
      {user?.emailVerified === false && <div>Επιβεβαίωσε το email σου για να ψηφίσεις ή να προτείνεις μάθημα.</div>}
      <ClassVote grade={grade} key={user?.id || 'guest'} track={track} setTrack={setTrack}
        canVote={Boolean(user) && user.emailVerified !== false} />
    </div>
  );
}
