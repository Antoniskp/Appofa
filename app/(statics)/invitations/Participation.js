'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { buildAuthPath } from '@/lib/auth-redirect';
import { messageAPI } from '@/lib/api/messages';

const primaryClass = 'inline-flex min-h-12 items-center rounded-xl bg-copper px-5 py-3 font-semibold text-white hover:bg-blue-600';
const linkClass = 'inline-flex min-h-11 items-center font-semibold text-blue-700 underline underline-offset-4';
const fieldClass = 'mt-1 block w-full min-w-0 rounded-lg border border-blue-300 bg-white px-3 py-2.5 text-base font-normal';

export function AccountLinks({ destination, action, labels, secondary = false }) {
  const { user } = useAuth();
  const actionClass = secondary ? linkClass : primaryClass;
  if (user) return <Link href={destination} className={actionClass}>{action}</Link>;
  return (
    <>
      <Link href={buildAuthPath('/register', destination)} className={actionClass}>{labels.register}</Link>
      <Link href={buildAuthPath('/login', destination)} className={linkClass}>{labels.login}</Link>
    </>
  );
}

export function InterestForm({ role, title, tasks, labels }) {
  const { user, loading } = useAuth();
  const [status, setStatus] = useState('idle');
  const pending = status === 'sending';

  async function submit(event) {
    event.preventDefault();
    if (pending || loading) return;
    const fields = new FormData(event.currentTarget);
    const task = fields.get('task') || labels.other;
    const message = fields.get('message').trim();
    const name = fields.get('name')?.trim() || user?.username;
    const email = fields.get('email')?.trim() || user?.email;
    if (!message || (!user && !name)) {
      setStatus('invalid');
      return;
    }
    setStatus('sending');
    try {
      const result = await messageAPI.create({
        type: 'contact', name, email, message,
        subject: `${labels.subject} · ${title} · ${task}`,
        metadata: { invitation: role, task },
      });
      setStatus(result.success ? 'sent' : 'error');
    } catch {
      setStatus('error');
    }
  }

  if (status === 'sent') {
    return <p role="status" className="self-start rounded-xl bg-white p-5 font-semibold text-[#163f40]">{labels.sent}</p>;
  }

  return (
    <form onSubmit={submit} className="min-w-0 space-y-4 text-sm font-semibold">
      <label className="block">
        {labels.task}
        <select disabled={pending} name="task" defaultValue="" className={fieldClass}>
          <option value="">{labels.other}</option>
          {tasks.map(task => <option key={task}>{task}</option>)}
        </select>
      </label>
      {!user && (
        <div className="grid gap-4 sm:grid-cols-2">
          <label>{labels.name}<input className={fieldClass} name="name" autoComplete="name" required maxLength={200} disabled={pending} /></label>
          <label>{labels.email}<input className={fieldClass} name="email" autoComplete="email" type="email" required disabled={pending} /></label>
        </div>
      )}
      <label className="block">
        {labels.message}
        <textarea name="message" rows={4} maxLength={5000} required disabled={pending} className={fieldClass} />
      </label>
      {['invalid', 'error'].includes(status) && <p role="alert" className="text-red-800">{labels[status]}</p>}
      <button type="submit" disabled={loading || pending} className="min-h-12 rounded-xl bg-charcoal px-5 py-3 text-base text-white hover:bg-blue-800 disabled:opacity-60">
        {pending ? labels.sending : labels.send}
      </button>
    </form>
  );
}
