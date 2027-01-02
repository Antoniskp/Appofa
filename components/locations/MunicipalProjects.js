'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/lib/auth-context';
import { apiRequest } from '@/lib/api/client';
import options from '@/lib/municipalProjectOptions.json';
import ProjectParticipation from './ProjectParticipation';
import ActivityFilters from './ActivityFilters';
import ProjectEditor from './ProjectEditor';

const button = 'rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800';
const panel = 'mb-8 scroll-mt-36 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 text-slate-950 shadow-sm sm:p-6 [overflow-wrap:anywhere]';

function useMoney() {
  const locale = useLocale();
  const formatter = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR', minimumFractionDigits: 0 });
  return value => value == null ? '—' : formatter.format(value);
}

function Stage({ data, draft }) {
  const t = useTranslations('municipality.tracker');
  const color = data.status === 'completed' ? 'bg-emerald-100 text-emerald-900' : 'bg-blue-50 text-blue-900';
  return <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
    {draft && <span className="rounded-full bg-amber-100 px-2 py-1">{t('draft')}</span>}
    <span className={'rounded-full px-2 py-1 ' + color}>{t(data.status)}</span>
    <span className="text-slate-600">{t(data.kind)} · {t(data.category)}</span>
  </div>;
}

function Milestone({ data, historical }) {
  const t = useTranslations('municipality.tracker');
  if (!data.milestone) return null;
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Athens' }).format(new Date());
  const pending = !historical && data.target && !['completed', 'cancelled'].includes(data.status)
    && data.target < today.slice(0, data.target.length);
  return <div className="border-l-2 border-blue-300 pl-3 text-sm">
    <span className="font-semibold">{t('milestone')} {data.target && '· ' + data.target}</span>
    <p>{data.milestone}</p>
    {pending && <p className="font-medium text-amber-800">{t('review')}</p>}
  </div>;
}

function Facts({ data, historical = false }) {
  const t = useTranslations('municipality.tracker');
  const money = useMoney();
  return <div className="space-y-4">
    {historical && <strong>{data.title}</strong>}
    {data.description && <p className="whitespace-pre-line">{data.description}</p>}
    <dl className="grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
      {['authority', 'funding', ...options.amounts].map(key => (
        <div key={key}>
          <dt className="text-sm text-slate-600">{t(key)}</dt>
          <dd className="font-semibold tabular-nums">{options.amounts.includes(key) ? money(data[key]) : data[key] || '—'}</dd>
        </div>
      ))}
    </dl>
    <Milestone data={data} historical={historical} />
    {data.studies?.length > 0 && <section>
      <h2 className="mb-2 text-xl font-semibold">{t('studies')}</h2>
      <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 px-4">
        {data.studies.map((item, index) => <li key={index} className="space-y-1 py-3">
          <p className="text-sm text-slate-600">{t(item.type)}{item.source && ' · ' + item.source}</p>
          <a href={item.url} target="_blank" rel="noopener noreferrer"
            className="font-semibold text-blue-700 underline underline-offset-2">{item.title} ↗</a>
          {item.description && <p className="whitespace-pre-line text-sm">{item.description}</p>}
        </li>)}
      </ul>
    </section>}
  </div>;
}

function Update({ data }) {
  const t = useTranslations('municipality.tracker');
  return <div className="space-y-2">
    <time className="text-sm text-slate-600">{data.date}</time>
    <p className="whitespace-pre-line">{data.note}</p>
    <p className="text-sm text-slate-600">{t(data.evidence)} · <a href={data.url} target="_blank" rel="noopener noreferrer"
      className="text-blue-700 underline underline-offset-2">{data.source} ↗</a></p>
  </div>;
}

function ProjectList({ projects, path }) {
  const t = useTranslations('municipality.tracker');
  const money = useMoney();
  const kinds = options.kind.map(value => ({
    value, label: t(`kinds.${value}`), count: projects.filter(p => p.current.kind === value).length,
  }));
  const [kind, setKind] = useState(() => kinds.find(item => item.count)?.value);
  const group = projects.filter(p => p.current.kind === kind);
  const [filters, setFilters] = useState({});
  const [sort, setSort] = useState('recent');
  const [expanded, setExpanded] = useState(false);
  const visible = group.filter(p => Object.entries(filters).every(([key, value]) => !value || p.current[key] === value));
  if (sort !== 'recent') {
    const [field, direction] = sort.split('-');
    const value = project => field === 'supportScore' ? project.supportScore : project.current[field];
    visible.sort((a, b) => {
      const left = value(a), right = value(b);
      if (left == null || right == null) return Number(left == null) - Number(right == null);
      const comparison = field === 'date' ? left.localeCompare(right) : left - right;
      return direction === 'asc' ? comparison : -comparison;
    });
  }
  const published = visible.filter(p => p.isPublished);
  function total(key) {
    const values = published.map(p => p.current[key]).filter(value => value != null);
    return values.length ? money(values.reduce((sum, value) => sum + Math.round(value * 100), 0) / 100) : '—';
  }
  if (!projects.length) return <p className="text-sm text-slate-600">{t('empty')}</p>;
  return <>
    {kinds.filter(item => item.count).length > 1
      ? <ActivityFilters label={t('kind')} options={kinds} value={kind} onChange={value => {
          setKind(value);
          setFilters({});
          setExpanded(false);
        }} />
      : <h3 className="font-semibold">{t(`kinds.${kind}`)} ({group.length})</h3>}
    {published.length > 0 && <div className="rounded-xl bg-slate-50 p-4">
      <p className="mb-2 text-xs text-slate-600">{t('totals')}</p>
      <dl className="grid gap-3 sm:grid-cols-2">
        {['budget', 'approved'].map(key => <div key={key}>
          <dt className="text-sm">{t(key)}</dt><dd className="text-xl font-bold tabular-nums">{total(key)}</dd>
        </div>)}
      </dl>
    </div>}
    <div className="flex flex-wrap gap-2">
      {['category', 'status'].map(key => <select key={key} aria-label={t(key)} value={filters[key] || ''}
        className="max-w-full rounded-lg border border-slate-300 bg-white p-2 text-sm"
        onChange={event => { setFilters({ ...filters, [key]: event.target.value }); setExpanded(false); }}>
        <option value="">{t(key)} · {t('all')}</option>
        {options[key].filter(value => group.some(p => p.current[key] === value))
          .map(value => <option key={value} value={value}>{t(value)}</option>)}
      </select>)}
      <select aria-label={t('sortProjects')} value={sort}
        className="max-w-full rounded-lg border border-slate-300 bg-white p-2 text-sm"
        onChange={event => { setSort(event.target.value); setExpanded(false); }}>
        <option value="recent">{t('recentUpdates')}</option>
        <option value="date-desc">{t('newestDate')}</option>
        <option value="date-asc">{t('oldestDate')}</option>
        {['supportScore', 'budget', 'approved'].map(key => <optgroup key={key} label={t(key)}>
          <option value={key + '-desc'}>{t(key)} · {t('highFirst')}</option>
          <option value={key + '-asc'}>{t(key)} · {t('lowFirst')}</option>
        </optgroup>)}
      </select>
    </div>
    {!visible.length && <p>{t('empty')}</p>}
    <div className="grid gap-3 lg:grid-cols-2">
      {(expanded ? visible : visible.slice(0, 4)).map(({ id, current, isPublished, owner, supportScore }) => (
        <Link key={id} href={(owner ? '/locations/' + encodeURIComponent(owner.slug || owner.id) : path) + '/projects/' + id} prefetch={false}
          className="flex min-w-0 flex-col gap-3 rounded-xl border border-slate-200 p-4 hover:border-blue-500">
          {owner && <span className="text-sm text-slate-600">{owner.name_local || owner.name}</span>}
          <Stage data={current} draft={!isPublished} />
          {supportScore != null && <span className="text-sm text-slate-700">{t('supportScore')} <strong>{supportScore}</strong></span>}
          <h3 className="text-lg font-semibold text-blue-800">{current.title} →</h3>
          <Milestone data={current} />
          <div className="mt-auto flex flex-wrap justify-between gap-2 text-sm text-slate-600">
            <span>{t('budget')} <strong>{money(current.budget)}</strong></span>
            <span>{t('approved')} <strong>{money(current.approved)}</strong></span>
            <time>{current.date}</time>
          </div>
        </Link>
      ))}
    </div>
    {visible.length > 4 && <button type="button" className="font-semibold text-blue-700" aria-expanded={expanded}
      onClick={event => {
        if (expanded) event.currentTarget.closest('section')?.scrollIntoView?.({ block: 'start' });
        setExpanded(!expanded);
      }}>
      {expanded ? t('less') : `${t('more')} (${visible.length})`}
    </button>}
  </>;
}

function Tracker({ endpoint, projectId, onCount }) {
  const participation = useTranslations('projectParticipation');
  const t = useTranslations('municipality.tracker');
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [editing, setEditing] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const url = projectId ? endpoint : endpoint + '?includeDescendants=false';
    apiRequest(url, { cache: 'no-store' }).then(result => {
      if (active) setData(result);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [endpoint, projectId, attempt]);

  useEffect(() => {
    onCount?.(data?.projects?.filter(project => project.isPublished).length ?? null);
  }, [data?.projects, onCount]);

  if (error) return <p role="alert">{t('error')} <button className="text-blue-700" onClick={() => {
    setError(false);
    setAttempt(attempt + 1);
  }}>{t('retry')}</button></p>;
  if (!data) return <p role="status">{t('loading')}</p>;
  const { location, project, projects, history, canManage } = data;
  const path = '/locations/' + encodeURIComponent(location.slug || location.id);
  function saved(record, opinions) {
    setEditing(false);
    if (!project) {
      setData({ ...data, projects: [record, ...projects] });
    } else {
      const entry = { revision: record.revision, snapshot: record.current };
      setData({ ...data, project: record, opinions, history: record.isPublished ? [entry, ...history] : history });
    }
  }

  return <>
    {project && <Link className="text-sm font-semibold text-blue-700" href={path + '#location-projects'}>
      ← {location.name_local || location.name} · {t('projects')}
    </Link>}
    <div className="flex flex-wrap items-center justify-between gap-3">
      {project ? <h1 className="text-2xl font-bold">{project.current.title}</h1>
        : <h2 className="text-xl font-semibold">{t('projects')}</h2>}
      {canManage && !editing && <button className={button} onClick={() => setEditing(true)}>
        {t(project ? 'edit' : 'add')}
      </button>}
    </div>
    {editing && canManage && <ProjectEditor location={location} project={project} onCancel={() => setEditing(false)} onSaved={saved} />}
    {!project ? <ProjectList key={projects.length} projects={projects} path={path} /> : <>
      <Stage data={project.current} draft={!project.isPublished} />
      <Facts data={project.current} />
      {project.isPublished && <a className="inline-block text-sm font-semibold text-blue-700 underline" href="#participation">{participation('participate')}</a>}
      {!project.isPublished && <Update data={project.current} />}
      {history.length > 0 && <h2 className="text-xl font-semibold">{t('history')}</h2>}
      <ol className="space-y-5 border-l border-slate-300 pl-5">
        {history.map(({ revision, snapshot }, index) => <li key={revision} className="relative space-y-2">
          <span className="absolute -left-[1.625rem] top-1 size-3 rounded-full bg-blue-600 ring-4 ring-white" />
          <Update data={snapshot} />
          {(index > 0 || !project.isPublished) && <>
            <Stage data={snapshot} />
            <details><summary className="mb-2 cursor-pointer text-sm font-semibold text-blue-700">{t('snapshot')}</summary>
              <Facts data={snapshot} historical />
            </details>
          </>}
        </li>)}
      </ol>
      {project.isPublished && <ProjectParticipation projectId={project.id} endpoint={endpoint} initial={data.opinions} />}
    </>}
  </>;
}

export default function MunicipalProjects({ locationId, projectId, onCount }) {
  const { user, loading } = useAuth();
  const endpoint = '/api/locations/' + encodeURIComponent(locationId) + '/projects' + (projectId ? '/' + encodeURIComponent(projectId) : '');
  return <section id="location-projects" className={panel}>
    {!loading && <Tracker key={endpoint + ':' + user?.id + ':' + user?.role} endpoint={endpoint} projectId={projectId} onCount={onCount} />}
  </section>;
}
