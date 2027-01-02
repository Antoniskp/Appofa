/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
jest.mock('next/link', () => ({ __esModule: true, default: ({ children, ...props }) => React.createElement('a', props, children) }));
jest.mock('next/navigation', () => ({ usePathname: () => '/civic-questions' }));
jest.mock('next-intl', () => ({
  useTranslations: namespace => (key, values) => {
    const path = namespace === 'civicQuestions.decision' ? 'decision.' + key : key;
    return values?.count !== undefined ? `${path}: ${values.count}` : path;
  },
  useLocale: () => 'en',
}));
jest.mock('@/lib/api', () => ({ civicQuestionAPI: { vote: jest.fn() } }));
const { civicQuestionAPI } = require('@/lib/api');
const Card = require('../components/civicQuestions/CivicQuestionCard').default;

const question = {
  id: 12, title: 'Do you agree with the proposed energy rules?', sourceType: 'parliament',
  status: 'open', creatorId: 1, resultsVisibility: 'always',
  totalVotes: 10, voteCounts: { agree: 6, disagree: 3, present: 1 },
  percentages: { agree: 60, disagree: 30, present: 10 }, myVote: null,
};

describe('Civic question cards', () => {
  let container, root;
  beforeEach(() => {
    jest.clearAllMocks();
    container = document.createElement('div'); document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(async () => { await act(async () => root.unmount()); container.remove(); });
  const render = async (overrides = {}, props = {}) => act(async () => root.render(React.createElement(Card, { civicQuestion: { ...question, ...overrides }, user: { id: 2 }, ...props })));
  const buttons = () => [...container.querySelectorAll('button')];

  test('renders proportional green/red/neutral segments and separate links without nesting ballot controls', async () => {
    await render();
    const bar = container.querySelector('[role="img"]');
    expect([...bar.children].map(segment => segment.style.width)).toEqual(['60%', '30%', '10%']);
    expect(bar.children[0].className).toContain('bg-green-600');
    expect(bar.children[1].className).toContain('bg-red-600');
    expect(bar.getAttribute('aria-label')).toContain('card.unsure: 10%');
    expect(buttons()).toHaveLength(3);
    expect(container.querySelector('a button')).toBeNull();
    expect(container.querySelector('h3 a').getAttribute('href')).toBe('/civic-questions/12');
  });

  test('submits directly, updates the selected answer and bar, and allows changing a vote', async () => {
    const updated = { ...question, myVote: 'disagree', totalVotes: 11, voteCounts: { agree: 6, disagree: 4, present: 1 }, percentages: { agree: 55, disagree: 36, present: 9 } };
    const onVoteSuccess = jest.fn();
    civicQuestionAPI.vote.mockResolvedValue({ success: true, data: updated });
    await render({}, { onVoteSuccess });
    await act(async () => buttons()[1].click());
    expect(civicQuestionAPI.vote).toHaveBeenCalledWith(12, 'disagree');
    expect(onVoteSuccess).toHaveBeenCalledWith(updated);
    expect(container.querySelector('[role="status"]').textContent).toBe('card.vote_saved');
    await render(updated, { onVoteSuccess });
    expect(buttons()[1].getAttribute('aria-pressed')).toBe('true');
    expect(parseFloat(container.querySelector('[role="img"]').children[1].style.width)).toBeCloseTo(4 / 11 * 100);
    await act(async () => buttons()[2].click());
    expect(civicQuestionAPI.vote).toHaveBeenLastCalledWith(12, 'present');
  });

  test('disables all answers while saving and reports a rejection without updating the results', async () => {
    let rejectVote;
    civicQuestionAPI.vote.mockImplementation(() => new Promise((resolve, reject) => { rejectVote = reject; }));
    const onVoteSuccess = jest.fn();
    await render({}, { onVoteSuccess });
    await act(async () => buttons()[0].click());
    expect(buttons().every(button => button.disabled)).toBe(true);
    await act(async () => rejectVote(new Error('Voting deadline has passed.')));
    expect(container.querySelector('[role="alert"]').textContent).toBe('Voting deadline has passed.');
    expect(onVoteSuccess).not.toHaveBeenCalled();
    expect(buttons().some(button => button.getAttribute('aria-pressed') === 'true')).toBe(false);
  });

  const decided = {
    decisionStage: 'approved', decisionDate: '2026-11-23', originalLink: 'https://example.org/decision',
    decisionSummary: 'New timetable approved.', officialVotes: { for: 8, against: 3, abstain: 0, verified: true, sameMotion: true },
  };
  test('a decision stays visible with independent open, closed and hidden participation', async () => {
    await render(decided);
    expect(container.textContent).toContain('decision.approved');
    expect(container.textContent).toContain(decided.decisionSummary);
    expect(container.textContent).toContain('decision.after');
    expect(container.querySelector('time').dateTime).toBe(decided.decisionDate);
    expect(container.textContent).toContain('decision.for 8 (73%)');
    expect(container.textContent).toContain('decision.aligned');
    expect(buttons()).toHaveLength(3);
    await render({ ...decided, status: 'closed', decisionStage: 'rejected' });
    expect(container.textContent).toContain('decision.opposed');
    expect(container.textContent).not.toContain('decision.after');
    expect(buttons()).toHaveLength(0);
    await render({ ...decided, canViewResults: false });
    expect(container.textContent).toContain(decided.decisionSummary);
    expect(container.textContent).not.toContain('decision.tally');
  });

  test('compares only verified identical motions with a real sample and counts neutral responses', async () => {
    for (const overrides of [{ officialVotes: { ...decided.officialVotes, verified: false } },
      { officialVotes: { ...decided.officialVotes, sameMotion: false } }, { resultsVisibility: 'after_vote' },
      { voteCounts: { agree: 0, disagree: 0, present: 0 } }]) {
      await render({ ...decided, ...overrides });
      expect(container.textContent).not.toContain('decision.tally');
    }
    await render({ ...decided, voteCounts: { agree: 5, disagree: 3, present: 2 } });
    expect(container.textContent).toContain('decision.noMajority');
  });

  test('groups participation with the decision and leaves the general invitation to the page', async () => {
    await render({ decisionStage: 'pending' });
    const header = container.querySelector('article').firstElementChild;
    expect(header.textContent).toContain('decision.pending');
    expect(header.textContent).toContain('card.participation_status');
    expect(container.textContent.match(/card.participation_status/g)).toHaveLength(1);
    expect(container.textContent).not.toContain('decision.before');
    await render({ parliamentaryConsultation: { publisherName: 'Publisher' } });
    expect(container.textContent).toContain('card.participation_status');
  });

  test('distinguishes a pending council decision, a recorded opinion and an unverified outcome', async () => {
    await render({ sourceType: 'municipal_council', decisionStage: 'pending' });
    expect(container.textContent).toContain('decision.beforeCouncil');
    await render({ decisionStage: 'negative_opinion' });
    expect(container.textContent).toContain('decision.afterOpinion');
    await render({ sourceStatus: 'Agenda item only' });
    expect(container.textContent).toContain('decision.unknown');
    expect(container.textContent).not.toContain('decision.before');
    expect(container.textContent).toContain('Agenda item only');
  });

  test('guests get a sign-in link and cannot cast votes', async () => {
    await render({}, { user: null });
    expect(buttons().every(button => button.disabled)).toBe(true);
    expect(container.querySelector('a[href="/login"]')).not.toBeNull();
    await act(async () => buttons()[0].click());
    expect(civicQuestionAPI.vote).not.toHaveBeenCalled();
  });

  test.each([
    { status: 'closed' }, { status: 'archived' }, { deadline: '2020-01-01T00:00:00Z' },
  ])('closed, archived and expired questions show results without ballot controls: %j', async overrides => {
    await render(overrides);
    expect(buttons()).toHaveLength(0);
    expect(container.querySelector('[role="img"]')).not.toBeNull();
  });

  test.each([
    { resultsVisibility: 'after_vote' }, { resultsVisibility: 'after_deadline' }, { canViewResults: false },
  ])('withholds restricted totals, proportions and button counts: %j', async overrides => {
    await render(overrides);
    expect(container.querySelector('[role="img"]')).toBeNull();
    expect(container.textContent).toContain(overrides.resultsVisibility === 'after_deadline' ? 'area.delayed' : 'results_unavailable');
    expect(buttons().map(button => button.textContent)).toEqual(['choices.agree', 'choices.disagree', 'card.unsure']);
    expect(container.textContent).not.toContain('participation_count:');
  });

  test('shows results after voting or closing, and renders no artificial support for zero votes', async () => {
    await render({ resultsVisibility: 'after_vote', myVote: 'present' });
    expect(container.querySelector('[role="img"]')).not.toBeNull();
    await render({ resultsVisibility: 'after_deadline', status: 'closed' });
    expect(container.querySelector('[role="img"]')).not.toBeNull();
    await render({ totalVotes: 0, voteCounts: { agree: 0, disagree: 0, present: 0 }, percentages: { agree: 0, disagree: 0, present: 0 } });
    expect(container.querySelector('[role="img"]').getAttribute('aria-label')).toBe('card.no_votes');
    expect([...container.querySelector('[role="img"]').children].map(segment => segment.style.width)).toEqual(['0%', '0%', '0%']);
  });
});
