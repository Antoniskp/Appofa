'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { buildAuthPath } from '@/lib/auth-redirect';
import { apiRequest } from '@/lib/api/client';
import { grades, timetable, subjectKey, year } from '@/src/data/curriculum';
import styles from './curriculum.module.css';

const levels = [...new Set(grades.map(item => item.level))];
const choices = { required: 'Υποχρεωτικό', optional: 'Επιλογής', no: 'Όχι', unsure: 'Δεν ξέρω' };
const path = (id, voting) => '/education/curriculum?grade=' + id + (voting ? '&view=vote' : '');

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

function CourseTable({ grade, groups, hours }) {
  return (
    <table className={styles.courses} aria-label={grade.label + ' ' + grade.level}>
      <thead>
        <tr>
          <th scope="col">{grade.level === 'Νηπιαγωγείο' ? 'Δραστηριότητα' : 'Μάθημα'}</th>
          <th scope="col">Ώρες / εβδομάδα</th>
        </tr>
      </thead>
      {groups.map(group => (
        <tbody key={group.title}>
          {groups.length > 1 && <tr><th colSpan={2} scope="rowgroup">{group.title}</th></tr>}
          {Object.entries(group.rows).map(([name, count]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{count}</td>
            </tr>
          ))}
        </tbody>
      ))}
      <tfoot><tr><th scope="row">Σύνολο εβδομάδας</th><td>{hours}</td></tr></tfoot>
    </table>
  );
}

function ClassVote({ grade, canVote, track, groups }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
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

export default function Curriculum({ id, voting }) {
  const router = useRouter();
  const { user, loading } = useAuth();
  const grade = grades.find(item => item.id === id);
  const tracks = Object.keys(grade.tracks || {});
  const [track, setTrack] = useState(Object.keys(grade.tracks || {})[0] || '');
  const { groups, hours } = timetable(grade, track);
  return (
    <div className={styles.root}>
      <div className={styles.heading}>
        <span>Ελλάδα · {year} · Ημερήσια σχολεία</span>
        <strong>{hours} διδακτικές ώρες / εβδομάδα</strong>
      </div>
      <div className={styles.picker}>
        <select aria-label="Βαθμίδα" value={grade.level} onChange={event => {
          const first = grades.find(item => item.level === event.target.value);
          router.push(path(first.id, voting), { scroll: false });
        }}>
          {levels.map(level => <option key={level}>{level}</option>)}
        </select>
        <select aria-label="Τάξη" value={id}
          onChange={event => router.push(path(event.target.value, voting), { scroll: false })}>
          {grades.filter(item => item.level === grade.level).map(item => (
            <option key={item.id} value={item.id}>{item.label}{grade.level !== 'Νηπιαγωγείο' && ' τάξη'}</option>
          ))}
        </select>
        {tracks.length > 0 && (
          <select aria-label={grade.id === 'e2' ? 'Τομέας' : grade.id === 'e3' ? 'Ειδικότητα' : 'Ομάδα προσανατολισμού'}
            value={track} onChange={event => setTrack(event.target.value)}>
            {tracks.map(name => <option key={name}>{name}</option>)}
          </select>
        )}
      </div>
      <nav className={styles.views} aria-label="Προβολή">
        <Link href={path(id, false)} aria-current={!voting} scroll={false}>Επίσημο πρόγραμμα</Link>
        <Link href={path(id, true)} aria-current={voting} scroll={false}>Ψηφοφορία και προτάσεις</Link>
      </nav>
      {voting ? (
        <>
          {!loading && !user && <div><Link href={buildAuthPath('/login', path(id, true))}>Συνδέσου</Link> με επιβεβαιωμένο email για να ψηφίσεις ή να προτείνεις μάθημα.</div>}
          {user?.emailVerified === false && <div>Επιβεβαίωσε το email σου για να ψηφίσεις ή να προτείνεις μάθημα.</div>}
          <ClassVote grade={grade} key={user?.id || 'guest'} track={track} groups={groups}
            canVote={Boolean(user) && user.emailVerified !== false} />
        </>
      ) : (
        <CourseTable grade={grade} groups={groups} hours={hours} />
      )}
      <div className={styles.sources}>
        {grade.note} {grade.common['Θρησκευτικά / Ηθική'] && 'Η Ηθική αφορά μαθητές με απαλλαγή από τα Θρησκευτικά.'}
        <div>Υπουργείο Παιδείας · {grade.sources.map(source => {
          const [issue, date] = source.split('/');
          return <a key={source} href={'https://api.et.gr/apiFEK/2/' + date + '/' + issue + '/pdf'}
            target="_blank" rel="noreferrer">ΦΕΚ Β΄ {source} ↗</a>;
        })}</div>
      </div>
    </div>
  );
}
