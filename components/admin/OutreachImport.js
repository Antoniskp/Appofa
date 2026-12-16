'use client';

import { useState } from 'react';
import { adminAPI } from '@/lib/api/admin';
import { personalize, starters } from './outreachTemplates';

export function newsletterContent({ subject, body }) {
  const htmlContent = body.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replace(/\r?\n/g, '<br>');
  return { subject, textContent: body, htmlContent };
}

export default function OutreachImport({ onApply, broadcast = false }) {
  const [templates, setTemplates] = useState([]);
  const [error, setError] = useState('');
  async function load() {
    try {
      const { data } = await adminAPI.outreachList(true);
      setTemplates([...data.filter(row => row.kind === 'template'), ...starters]);
      setError('');
    } catch {
      setError('Αδυναμία φόρτωσης προτύπων.');
    }
  }
  function apply(event) {
    const template = templates[event.target.value];
    event.target.value = '';
    if (!template) return;
    const content = personalize(template, template.language === 'el' ? 'Κοινότητα' : 'Community');
    if (broadcast && content.body.length > 500) return setError('Το κείμενο υπερβαίνει τους 500 χαρακτήρες.');
    if (content.subject.length > 200) return setError('Ο τίτλος υπερβαίνει τους 200 χαρακτήρες.');
    if (!window.confirm('Αντικατάσταση τίτλου και κειμένου; Το κοινό δεν αλλάζει.')) return;
    setError('');
    onApply(content);
  }
  return (
    <div className="my-3 text-sm text-blue-700">
      {templates.length ? (
        <select aria-label="Πρότυπα επικοινωνίας" className="max-w-full rounded-lg border p-2" onChange={apply}>
          <option value="">Εισαγωγή προτύπου χωρίς παραλήπτες</option>
          {templates.map((t, i) => <option key={i} value={i}>{t.name} · {t.language.toUpperCase()}</option>)}
        </select>
      ) : <button type="button" onClick={load}>Εισαγωγή από πρότυπα επικοινωνίας</button>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
    </div>
  );
}
