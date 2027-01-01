'use client';

import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { CheckIcon, EyeSlashIcon, GlobeAltIcon, ArrowUpRightIcon, XMarkIcon } from '@heroicons/react/24/outline';

function VoteConsent({ isPublic }) {
  const VisibilityIcon = isPublic ? GlobeAltIcon : EyeSlashIcon;

  return (
    <form method="dialog" className="m-0 flex max-h-[90dvh] flex-col">
      <header className="flex items-center justify-between gap-2 px-5 pt-4 sm:px-7 sm:pt-6">
        <h2 id="vote-title" className="text-xl font-bold tracking-tight">Επιβεβαίωση ψήφου</h2>
        <button value="cancel" aria-label="Κλείσιμο" className="grid size-10 shrink-0 place-items-center rounded-full text-gray-500 hover:bg-ivory hover:text-charcoal">
          <XMarkIcon className="size-5" />
        </button>
      </header>
      <div className="space-y-4 overflow-y-auto overscroll-contain px-5 py-4 text-sm leading-6 sm:px-7 sm:pb-6">
        <div className="flex gap-3 rounded-2xl bg-ivory p-4 text-blue-800">
          <VisibilityIcon className="mt-0.5 size-5 shrink-0 text-copper" />
          <div>
            <h3 className="font-bold">{isPublic ? 'Δημόσια ψήφος' : 'Ψήφος με κρυφό όνομα'}</h3>
            <p>{isPublic
              ? 'Επιλέγω επίσης να εμφανίζεται δημόσια το όνομά μου δίπλα στην επιλογή μου.'
              : 'Το όνομά μου αποκρύπτεται από τους άλλους χρήστες. Η ψηφοφορία δεν είναι μυστική.'}</p>
          </div>
        </div>
        <p id="vote-consent">
          Είμαι <strong>τουλάχιστον 16 ετών</strong> και συγκατατίθεμαι ρητά στην αποθήκευση και καταμέτρηση αυτής της ψήφου, η οποία μπορεί να αποκαλύπτει πολιτικές απόψεις.
        </p>
        <p className="text-gray-600">
          Η επιλογή συνδέεται με τον λογαριασμό μου ή, ως επισκέπτη, με cookie και κωδικό από την IP (μία ψήφος επισκέπτη ανά IP). Μπορώ να την αποσύρω στη σελίδα της ψηφοφορίας.
        </p>
        <a href="/privacy" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-blue-600 underline-offset-4 hover:underline">
          Πολιτική απορρήτου <ArrowUpRightIcon className="size-4" />
        </a>
      </div>
      <footer className="flex gap-1 min-[360px]:gap-3 border-t border-brand-border p-4 sm:justify-end sm:px-7 sm:py-5">
        <button value="cancel" className="min-h-11 rounded-xl px-2 min-[360px]:px-4 text-sm font-semibold text-gray-600 hover:bg-ivory">Ακύρωση</button>
        <button value="confirm" className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-2 min-[360px]:px-4 text-sm font-semibold text-white hover:bg-blue-700 sm:flex-none">
          <CheckIcon className="hidden size-5 shrink-0 min-[360px]:block" strokeWidth={2.5} />
          Συμφωνώ και ψηφίζω
        </button>
      </footer>
    </form>
  );
}

export function confirmPollVote(visibility) {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog');
    dialog.className = 'm-auto w-[calc(100%-2rem)] max-w-lg rounded-3xl bg-white p-0 text-charcoal shadow-2xl backdrop:bg-charcoal/50 backdrop:backdrop-blur-sm motion-safe:animate-fadeIn';
    dialog.setAttribute('aria-labelledby', 'vote-title');
    dialog.setAttribute('aria-describedby', 'vote-consent');
    document.body.append(dialog);
    const root = createRoot(dialog);
    dialog.onclose = () => {
      root.unmount();
      dialog.remove();
      resolve(dialog.returnValue === 'confirm');
    };
    dialog.onclick = event => {
      if (event.target === dialog) dialog.close();
    };
    flushSync(() => root.render(<VoteConsent isPublic={visibility === 'public'} />));
    dialog.showModal();
  });
}
