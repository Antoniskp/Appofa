/** @jest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { useSearchParams, useRouter } from 'next/navigation';
import DreamTeamCountryPage from '@/app/dream-team/[countryCode]/page';
import { positions } from '@/config/governmentPositions.json';

jest.mock('next/navigation', () => ({
  useParams: () => ({ countryCode: 'gr' }),
  useSearchParams: jest.fn(),
  useRouter: jest.fn(),
}));
jest.mock('@/lib/auth-context', () => {
  const user = { id: 1 };
  return { useAuth: () => ({ user }) };
});
jest.mock('@/lib/api/persons.js', () => ({ personAPI: { unifiedSearch: async () => ({ data: [] }) } }));
jest.mock('@/lib/api/dreamTeamAPI.js', () => {
  const empty = async () => ({ success: true, data: [] });
  return { dreamTeamAPI: {
    getPositions: empty, getResults: empty, getCountries: empty,
    getMyVotes: empty, getMyFormations: empty, getPublicFormations: empty,
  } };
});

test.each(['', 'prothypoyrgos', 'ypoyrgos-ygeias', 'ypoyrgos-paideias', 'ypoyrgos-ethnikis-oikonomias'])(
  'the invitation opens a new cabinet and focuses the requested field (%s)', async role => {
    const params = new URLSearchParams('tab=formations&new=1');
    if (role) params.set('role', role);
    useSearchParams.mockReturnValue(params);
    const replace = jest.fn();
    useRouter.mockReturnValue({ replace });
    const container = document.body.appendChild(document.createElement('div'));
    const root = createRoot(container);
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    try {
      await act(async () => root.render(<DreamTeamCountryPage />));
      if (role) {
        expect(document.activeElement.getAttribute('aria-label')).toBe(positions.find(p => p.slug === role).title);
      } else {
        expect(document.activeElement.id).toBe('formation-name');
      }
      await act(async () => container.querySelector('button[aria-label="Πίσω"]').click());
      expect(replace).toHaveBeenCalledWith('/dream-team/gr?tab=formations', { scroll: false });
    } finally {
      await act(async () => root.unmount());
      container.remove();
      delete globalThis.IS_REACT_ACT_ENVIRONMENT;
    }
  },
);
