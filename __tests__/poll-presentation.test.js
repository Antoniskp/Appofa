/** @jest-environment <rootDir>/jest-jsdom-env.js */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let mockChartProps;
jest.mock('react-chartjs-2', () => {
  const Chart = require('react').forwardRef((props, _ref) => { mockChartProps = props; return null; });
  return { Bar: Chart, Pie: Chart, Doughnut: Chart };
});
jest.mock('@/lib/api', () => ({ pollAPI: {} }));
const Results = require('../components/polls/PollResults').default;
const Ballot = require('../components/polls/PartyBallot').default;

const poll = { id: 44, type: 'simple', purpose: 'voting_intention', options: [
  { id: 1, text: 'ΠΑΣΟΚ', voteCount: 1 },
  { id: 2, text: 'Νέα Δημοκρατία', voteCount: 3 },
  { id: 3, text: 'Δεν έχω αποφασίσει', voteCount: 0 },
] };
describe('Poll presentation', () => {
  let container, root;
  beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); });
  afterEach(async () => { await act(async () => root.unmount()); container.remove(); });
  test('party selection is separate from submission and neutral choices have their own fieldset', async () => {
    const onSelect = jest.fn();
    await act(async () => root.render(<Ballot poll={poll} selectedOptionId={2} onSelect={onSelect} />));
    const groups = container.querySelectorAll('fieldset');
    expect(groups).toHaveLength(2);
    expect(groups[0].querySelectorAll('input')).toHaveLength(2);
    expect(groups[1].textContent).toContain('Δεν έχω αποφασίσει');
    expect(container.querySelector('input[value="2"]').checked).toBe(true);
    await act(async () => container.querySelector('input[value="1"]').click());
    expect(onSelect).toHaveBeenCalledWith(1);
    expect(container.querySelector('button')).toBeNull();
  });
  test('chart interactions highlight the correct legend entry, retaining colors when sorted', async () => {
    await act(async () => root.render(<Results poll={poll} />));
    const originalColors = [...mockChartProps.data.datasets[0].backgroundColor];
    await act(async () => mockChartProps.options.onClick(null, [{ index: 1 }]));
    expect(container.querySelector('button[aria-label^="Νέα Δημοκρατία:"]').getAttribute('aria-pressed')).toBe('true');
    await act(async () => container.querySelector('button[aria-label="Εναλλαγή σειράς ταξινόμησης"]').click());
    expect(mockChartProps.data.labels[0]).toBe('Νέα Δημοκρατία');
    expect(mockChartProps.data.datasets[0].backgroundColor[0]).toBe(originalColors[1]);
    await act(async () => mockChartProps.options.onHover(null, [{ index: 1 }]));
    expect(container.querySelector('button[aria-label^="ΠΑΣΟΚ:"]').getAttribute('aria-pressed')).toBe('true');
  });

  test('shows independent account and guest percentages and the empty account state', async () => {
    const messages = require('../messages/el.json').polls.vote_breakdown;
    const formatter = jest.spyOn(require('next-intl'), 'useFormatter').mockReturnValue({
      number: (value, options) => new Intl.NumberFormat('en', options).format(value),
    });
    const openPoll = {
      id: 45,
      type: 'binary',
      visibility: 'public',
      voteRestriction: 'anyone',
      options: [
        { id: 1, text: 'Ναι', voteCount: 4, authenticatedVotes: 3 },
        { id: 2, text: 'Όχι', voteCount: 5, authenticatedVotes: 1 },
      ],
    };

    try {
      await act(async () => root.render(<Results poll={openPoll} />));
      const [account, guest] = container.querySelectorAll('section');
      expect(account.getAttribute('aria-label')).toBe(messages.account);
      expect(guest.getAttribute('aria-label')).toBe(messages.guest);
      expect(account.querySelector('li strong').textContent).toBe('75%');
      expect(guest.querySelector('li strong').textContent).toBe('20%');

      const guestOnlyPoll = { ...openPoll, options: openPoll.options.map(option => ({ ...option, authenticatedVotes: 0 })) };
      await act(async () => root.render(<Results poll={guestOnlyPoll} />));
      expect(account.textContent).toContain(messages.account_empty);
      expect(account.querySelector('li')).toBeNull();
      expect(guest.querySelectorAll('li')).toHaveLength(2);

      await act(async () => root.render(<Results poll={openPoll} canView={false} />));
      expect(container.querySelector('section')).toBeNull();
    } finally {
      formatter.mockRestore();
    }
  });
});
