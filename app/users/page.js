import { Suspense } from 'react';
import PersonDirectory from './PersonDirectory';

export default function UsersPage() {
  return (
    <div className="min-h-screen bg-slate-50 py-6 sm:py-9">
      <div className="app-container">
        <Suspense fallback={<p role="status">Φόρτωση καταλόγου…</p>}>
          <PersonDirectory />
        </Suspense>
      </div>
    </div>
  );
}
