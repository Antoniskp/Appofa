/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document, Node */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let mockUser = null;
const mockGet = jest.fn();
jest.mock('next/link', () => ({ __esModule: true, default: ({ href, children, prefetch: _prefetch, scroll: _scroll, ...props }) => require('react').createElement('a', { href, ...props }, children) }));
jest.mock('next/dynamic', () => loader => {
  const isMap = loader.toString().includes('PoliticalMapWidget');
  return isMap
    ? props => require('react').createElement('div', { 'data-testid': 'territory-map', 'data-home-location': props.homeLocationId })
    : require('../components/articles/VideoThumbnailCard').default;
});
jest.mock('@/lib/auth-context', () => ({ useAuth: () => ({ user: mockUser, loading: false }) }));
jest.mock('@/lib/api', () => ({
  civicQuestionAPI: { getAll: jest.fn().mockResolvedValue({ success: true, data: [] }) },
  homepageAPI: { get: (...args) => mockGet(...args) },
  suggestionAPI: { getProgress: jest.fn().mockResolvedValue({ success: true, data: [] }) },
}));
jest.mock('@/components/geo/CountryEntryPopup', () => () => null);
jest.mock('@/components/OnboardingCard', () => () => null);
jest.mock('@/components/HomeHero', () => props => require('react').createElement('div', { 'data-testid': 'original-hero' }, props.featuredPoll?.title));
jest.mock('@/components/HomeActionLanes', () => () => require('react').createElement('div', { 'data-testid': 'action-lanes' }));
jest.mock('@/components/GovernmentSnapshotSection', () => () => require('react').createElement('div', { 'data-testid': 'government' }));
jest.mock('@/components/SuggestionCard', () => ({ suggestion }) => require('react').createElement('p', null, suggestion.title));
jest.mock('@/components/polls/PollCard', () => ({ poll }) => require('react').createElement('p', null, poll.title));
jest.mock('@/components/articles/ArticleCard', () => ({ article }) => require('react').createElement('p', null, article.title));
const mockPositions = jest.fn();
const mockVote = jest.fn();
jest.mock('@/lib/api/positions', () => ({ positionAPI: { list: (...args) => mockPositions(...args), vote: (...args) => mockVote(...args) } }));
const Home = require('../components/home/HomePageClient').default;
const PolicyQuiz = require('../components/home/PolicyQuiz').default;
const PartyAgreementResults = require('../components/positions/PartyAgreementResults').default;
const { selectDirectoryCountry } = require('../hooks/useDirectoryCountry');
const payload = { suggestions: [{ id: 1, title: 'Public sample proposal' }], polls: [], latestNews: [{ id: 2, title: 'Local news', type: 'news' }], latestArticles: [{ id: 3, title: 'Community article', type: 'articles' }], videos: [{ id: 4, title: 'Community video' }], prefectures: [{ id: 12, name: 'Attica' }], manifestData: [{ slug: 'public-commitment', title: 'Public commitment', randomSupporters: [] }] };
const quizText = require('../messages/el.json').policyQuiz;
const policy = (id, title, partyId = 1, categoryId = 1) => ({
  id, positionId: id + 100, title, body: 'Policy text',
  position: { organization: { id: partyId, type: 'party', name: `Party ${partyId}` }, category: { id: categoryId, slug: 'housing', name: 'Housing' } },
  explanation: 'A plain-language explanation.',
  sources: [{ sourceUrl: 'https://example.org/article', originalSourceUrl: 'https://example.org/manifesto' }],
});

describe('Political map homepage', () => {
  const clickQuizButton = name => act(async () => {
    const buttons = [...container.querySelectorAll('#policy-vote button')];
    expect(buttons.map(button => button.textContent)).toContain(name);
    buttons.find(button => button.textContent === name).click();
  });

  test('lets guests answer, see the source and review results before signing up', async () => {
    mockPositions.mockResolvedValue({ data: { positions: [policy(9, 'Safer crossings'), policy(11, 'Accessible buses', 2, 2), policy(10, 'Public housing')] } });
    await render();
    const card = container.querySelector('#policy-vote');
    expect(card.textContent).toContain('Safer crossings');
    expect(card.textContent).toContain('A plain-language explanation.');
    expect(card.textContent).not.toContain('Party 1');
    expect(card.querySelector('a[href^="/register?next="]')).toBeNull();
    await clickQuizButton(quizText.agree);
    expect(card.querySelector('a[href="https://example.org/manifesto"]').textContent).toBe(quizText.source);
    await clickQuizButton(quizText.next);
    expect(card.textContent).toContain('Accessible buses');
    await clickQuizButton(quizText.skip);
    expect(card.textContent).toContain('Public housing');
    await clickQuizButton(quizText.unsure);
    await clickQuizButton(quizText.see_results);
    expect(card.textContent).toContain(quizText.results);
    expect(card.querySelector('details a[href="/positions/109"]').textContent).toBe('Safer crossings');
    expect(card.querySelector('details a[href="/positions/110"]').textContent).toBe('Public housing');
    expect(card.querySelector('details a[href="/positions/111"]')).toBeNull();
    expect(card.querySelector('a[href^="/register?next="]').href).toContain(encodeURIComponent('/#policy-vote'));
    expect(card.querySelector('a[href="/profile#party-alignment"]')).toBeNull();
    expect(mockVote).not.toHaveBeenCalled();
  });
  let container, root;
  beforeEach(() => {
    sessionStorage.clear();
    document.cookie = 'appofa_directory_country=; Max-Age=0; Path=/';
    mockPositions.mockReset().mockResolvedValue({ data: { positions: [] } });
    mockVote.mockReset().mockResolvedValue({ data: {} });
    mockUser = null;
    mockGet.mockReset().mockResolvedValue({ success: true, data: payload });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(async () => { await act(async () => root.unmount()); container.remove(); });
  const render = async () => { await act(async () => root.render(React.createElement(Home))); };
  test('links the existing parliamentary question and displays its vote shares', async () => {
    require('@/lib/api').civicQuestionAPI.getAll.mockResolvedValueOnce({ success: true, data: [{
      id: 12, title: 'Energy rules', sourceType: 'parliament', status: 'closed',
      resultsVisibility: 'always', totalVotes: 10, voteCounts: { agree: 6, disagree: 3, present: 1 },
      percentages: { agree: 60, disagree: 30, present: 10 },
    }] });
    await render();
    const link = container.querySelector('h3 a[href="/civic-questions/12?from=parliament"]');
    expect(link.textContent).toBe('Energy rules');
    expect(link.closest('article').textContent).toContain('60%');
  });
  test('keeps unrelated global tags out of the community suggestions header', async () => {
    mockGet.mockResolvedValueOnce({ success: true, data: { ...payload, tags: { suggestion: ['ai stem splitter'] } } });
    await render();
    const section = container.querySelector(`section[aria-label="${require('../messages/el.json').home.top_suggestions_title}"]`);
    expect(section.textContent).toContain('Public sample proposal');
    expect(section.textContent).not.toContain('ai stem splitter');
    expect(section.querySelector('a[href="/suggestions"]')).toBeTruthy();
  });
  test('links the ranked places to their location pages in order', async () => {
    const activeLocations = ['greece', 'ithaca', 'rhodes'].map((slug, id) => ({ id, slug, name: slug, topicCount: 3 - id }));
    mockGet.mockResolvedValue({ success: true, data: { ...payload, activeLocations } });
    await render();
    const cards = container.querySelectorAll('[aria-labelledby="active-places"] a');
    expect([...cards].map(card => card.getAttribute('href'))).toEqual(['/locations/greece', '/locations/ithaca', '/locations/rhodes']);
  });
  test('shows a single breaking link and labels the featured category headline', async () => {
    const priorityUntil = new Date(Date.now() + 3600000).toISOString();
    const breaking = { id: 42, type: 'news', title: 'Emergency update', newsPlacement: 'breaking', priorityUntil };
    const featured = { id: 43, type: 'news', title: 'National debate', newsPlacement: 'featured', priorityUntil };
    mockGet.mockResolvedValueOnce({ success: true, data: { ...payload, latestNews: [breaking], latestGreekNews: [breaking, featured] } });
    await render();
    const links = container.querySelectorAll('a[href^="/news/42"]');
    expect(links).toHaveLength(1);
    expect(links[0].textContent).toContain(require('../messages/el.json').news.breaking);
    expect(container.querySelector('a[href^="/news/43"]').textContent).toContain(require('../messages/el.json').news.featured);
  });

  test.each([false, true])('hides publisher references in all quiz copy until answering (standalone %s)', async standalone => {
    const proposal = policy(12, 'Η Νέα Δημοκρατία προτείνει αλλαγές');
    proposal.position.organization = { id: 2, name: 'ΝΕΑ ΔΗΜΟΚΡΑΤΙΑ', slug: 'nd' };
    proposal.body = 'Η πρόταση της Νέας Δημοκρατίας για τα λεωφορεία.';
    proposal.explanation = 'Η Ν.Δ. προτείνει περισσότερα δρομολόγια. https://nd.gr/example';
    mockPositions.mockResolvedValueOnce({ data: { positions: [proposal] } });
    if (standalone) await act(async () => root.render(React.createElement(PolicyQuiz, { standalone })));
    else await render();
    const card = container.querySelector('#policy-vote');
    expect(card.textContent).toContain('Το κόμμα προτείνει αλλαγές');
    expect(card.textContent).toContain('Η πρόταση του κόμματος για τα λεωφορεία.');
    expect(card.querySelector('details').textContent).toContain('Το κόμμα προτείνει περισσότερα δρομολόγια.');
    expect(card.textContent).not.toMatch(/Δημοκρατ|Ν\.Δ|nd\.gr/i);
    await clickQuizButton(quizText.agree);
    expect(card.textContent).toContain(proposal.title);
    expect(card.textContent).toContain(proposal.body);
    expect(card.querySelector('a[href="https://example.org/manifesto"]')).toBeTruthy();
    await clickQuizButton(quizText.see_results);
    expect(card.textContent).toContain(proposal.title);
    expect(card.textContent).toContain(proposal.position.organization.name);
  });
  test('the dedicated quiz shares only its public URL and keeps guest answers through login', async () => {
    mockPositions.mockResolvedValueOnce({ data: { positions: [
      policy(1, 'First'), policy(2, 'Second'), policy(3, 'Third'), policy(4, 'Fourth', 2, 2),
    ] } });
    const renderQuiz = () => act(async () => root.render(React.createElement(PolicyQuiz, { standalone: true })));
    await renderQuiz();
    const round = ['agree', 'unsure', 'disagree', 'unsure'];
    for (const [index, answer] of round.entries()) {
      await clickQuizButton(quizText[answer]);
      await clickQuizButton(index === round.length - 1 ? quizText.see_results : quizText.next);
    }
    expect([...container.querySelectorAll('li strong')]).toHaveLength(0);
    expect(container.textContent).toContain(quizText.limited_evidence);
    expect(container.textContent).toContain(quizText.no_decided_answers);
    expect(container.querySelector('a[download]').getAttribute('href')).toBe('/quiz/card/el');
    await clickQuizButton(quizText.share);
    const url = document.location.origin + '/quiz';
    expect(container.querySelector('[role="dialog"] input').value).toBe(url);
    expect(new URL(container.querySelector('a[href^="https://www.facebook.com/"]').href).searchParams.get('u')).toBe(url);
    const login = container.querySelector('a[href^="/login?"]');
    expect(new URL(login.href).searchParams.get('next')).toBe('/quiz#policy-vote');
    expect(new URL(container.querySelector('a[href^="/register?"]').href).searchParams.get('next')).toBe('/quiz#policy-vote');
    await act(async () => {
      login.addEventListener('click', event => event.preventDefault(), { once: true });
      login.click();
    });
    mockUser = { id: 17 };
    await renderQuiz();
    expect(mockVote).not.toHaveBeenCalled();
    await clickQuizButton(quizText.save);
    expect(mockVote).toHaveBeenCalledTimes(4);
  });
  test('puts the political widget after the hero and before participation, news and polls', async () => {
    await render();
    expect(container.querySelector('#founder-note')).toBeNull();
    expect(container.querySelector('a[href="/citizens-parliament"]')).toBeTruthy();
    expect(require('@/lib/api').civicQuestionAPI.getAll).toHaveBeenCalledWith({ countryCode: 'GR', scope: 'parliament', sortBy: 'newest', limit: 3 });
    for (const id of ['original-hero', 'territory-map', 'action-lanes']) expect(container.querySelector('[data-testid="' + id + '"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="government"]')).toBeNull();
    expect(container.textContent).not.toContain('Τι έγινε μετά τη συμμετοχή;');
    const sections = container.querySelectorAll('section');
    const widget = container.querySelector('[data-testid="territory-map"]');
    expect(sections[1].querySelector('a[href="/citizens-parliament"]')).toBeTruthy();
    expect(sections[0].contains(widget)).toBe(true);
    expect(sections[0].querySelector('a[href="/map?layer=political"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="original-hero"]').compareDocumentPosition(widget) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(mockPositions).toHaveBeenCalledWith(expect.objectContaining({ voteView: 'all', pool: 'quiz' }));
    expect(sections[2].querySelector('#policy-vote')).toBeTruthy();
    const partyCopy = require('../messages/el.json').home.party_participation;
    expect(sections[2].textContent).toContain(partyCopy.title);
    expect(sections[2].querySelector('a[href="/elections/political-parties"]').textContent.trim()).toBe(partyCopy.browse);
    expect(sections[3].textContent).toContain('Local news');
    expect(sections[4].textContent).toContain('Δημοφιλείς ψηφοφορίες');
    expect(sections[4].compareDocumentPosition(container.querySelector('[data-testid="action-lanes"]')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const text of ['Local news', 'Community article', 'Community video', 'Public commitment']) expect(container.textContent).toContain(text);
    expect(container.querySelector('#home-area')).toBeNull();
  });
  test('shows varied activity for the saved area and removes it on logout', async () => {
    mockUser = { id: 1, votingLocationId: 77, homeLocation: { id: 42, slug: 'athens', name: 'Athens', name_local: 'Αθήνα' } };
    mockGet.mockImplementation(async locationId => ({ success: true, data: locationId === 42 ? {
      latestNews: [{ id: 8, title: 'Road closure', newsApprovedAt: '2026-11-24T10:00:00Z' }],
      suggestions: [
        { id: 1, title: 'Broken streetlight', type: 'problem', createdAt: '2026-11-28T10:00:00Z' },
        { id: 2, title: 'Better signs', type: 'idea', createdAt: '2026-11-27T10:00:00Z' },
        { id: 3, title: 'More benches', type: 'idea', createdAt: '2026-11-26T10:00:00Z' },
      ],
      polls: [{ id: 7, title: 'Playground poll', createdAt: '2026-11-23T10:00:00Z' }],
    } : payload }));
    await render();
    expect(mockGet).toHaveBeenCalledWith(42, ['latestNews', 'latestArticles', 'suggestions', 'polls']);
    expect(container.querySelector('[data-testid="territory-map"]').getAttribute('data-home-location')).toBe('77');
    const activity = container.querySelectorAll('section')[3];
    expect(activity.getAttribute('aria-label')).toBe('Στην περιοχή σου · Αθήνα');
    expect(activity.querySelector('a[href="/locations/athens"]').textContent).toContain('Δες τη σελίδα της περιοχής');
    expect([...activity.querySelectorAll('h3')].map(heading => heading.textContent)).toEqual(['Broken streetlight', 'Road closure', 'Playground poll']);
    expect(activity.querySelector('a[href="/suggestions/1"]').textContent).toContain('Πρόβλημα');
    expect(activity.querySelector('a[href="/news/8-road-closure"] time').dateTime).toBe('2026-11-24T10:00:00.000Z');
    expect(activity.querySelector('a[href="/polls/7-playground-poll"]').textContent).toContain('Δες την ψηφοφορία');
    mockPositions.mockReset().mockResolvedValue({ data: { positions: [] } });
    mockUser = null;
    await render();
    expect(container.querySelector('section[aria-label^="Στην περιοχή σου"]')).toBeNull();
  });

  test('shows three recent video cards with full-frame previews and a dated category', async () => {
    mockGet.mockResolvedValue({ success: true, data: {
      ...payload,
      tags: { article: ['unrelated tag'] },
      videos: [1, 2, 3, 4].map(id => ({
        id, title: `Video ${id}`, sourceProvider: 'tiktok', category: 'Οικονομία',
        sourceMeta: { thumbnailUrl: '/images/test-video.png', authorName: 'Video creator' },
        createdAt: '2026-11-29T08:00:00Z',
      })),
    } });
    await render();
    const videos = container.querySelector('section[aria-label="Τελευταία Βίντεο"]');
    expect(videos.querySelector('a[href="/videos"]').textContent).toBe('Όλα τα βίντεο');
    expect([...videos.querySelectorAll('h3')].map(heading => heading.textContent)).toEqual(['Video 1', 'Video 2', 'Video 3']);
    const first = videos.querySelector('a[href="/videos/1-video-1"]');
    expect(first.querySelector('img').classList.contains('object-contain')).toBe(true);
    expect(first.querySelector('time').dateTime).toBe('2026-11-29T08:00:00.000Z');
    expect(first.textContent).toContain('Οικονομία');
    expect(first.textContent).toContain('Video creator');
    expect(videos.textContent).not.toContain('unrelated tag');
  });

  test('leads with the analysis and puts poll questions ahead of topics', async () => {
    mockGet.mockResolvedValue({ success: true, data: {
      ...payload,
      latestAnalysis: [{ id: 6, title: 'Lead analysis', type: 'analysis' }],
      latestGreekNews: [{ id: 8, title: 'Greek headline', type: 'news' }],
      latestWorldNews: [{ id: 9, title: 'World headline', type: 'news' }],
      polls: [{ id: 7, title: 'Street safety poll' }],
    } });
    await render();
    const editorial = container.querySelector('section[aria-label="Ειδήσεις, απόψεις και αναλύσεις"]');
    expect([...editorial.querySelectorAll('h3, h4')].map(heading => heading.textContent)).toEqual(['Lead analysis', 'Ελλάδα', 'Greek headline', 'Κόσμος', 'World headline']);
    expect(editorial.querySelector('a[href="/analyses"]').textContent).toBe('Όλες οι αναλύσεις');
    expect(editorial.querySelector('a[href="/news"]').textContent).toBe('Όλες οι ειδήσεις');
    const categoryLinks = [...editorial.querySelectorAll('h3 a')];
    expect(categoryLinks.map(link => decodeURIComponent(new URL(link.href).pathname))).toEqual([
      '/news/category/ελλάδα',
      '/news/category/κόσμος',
    ]);
    expect(container.textContent.match(/Lead analysis/g)).toHaveLength(1);

    const polls = container.querySelector('section[aria-label="Δημοφιλείς ψηφοφορίες"]');
    expect(polls.querySelector('nav').previousElementSibling.textContent).toBe('Street safety poll');
  });

  test('reveals attribution after a signed-in vote and advances through the loaded round', async () => {
    mockUser = { id: 17 };
    mockPositions.mockResolvedValueOnce({ data: { positions: [policy(9, 'Sample policy'), policy(10, 'Second policy')] } });
    await render();
    const card = container.querySelector('#policy-vote');
    expect(card.textContent).toContain('Sample policy');
    expect(card.textContent).not.toContain('Party 1');
    await clickQuizButton(quizText.agree);
    expect(mockVote).toHaveBeenCalledWith(9, 1);
    expect(card.querySelector('a[href="https://example.org/manifesto"]')).toBeTruthy();
    await clickQuizButton(quizText.next);
    expect(card.textContent).toContain('Second policy');
    expect(mockPositions).toHaveBeenCalledTimes(1);
    expect(mockPositions).toHaveBeenLastCalledWith(expect.objectContaining({ voteView: 'unanswered', pool: 'quiz' }));
    expect(card.querySelector('a[href="/profile#party-alignment"]').textContent).toBe(require('../messages/el.json').signupJourney.policy_results_link);
  });

  test('restores guest results after auth and retries only answers that remain unsaved', async () => {
    mockPositions.mockResolvedValueOnce({ data: { positions: [policy(9, 'First proposal'), policy(10, 'Second proposal')] } });
    await render();
    await clickQuizButton(quizText.agree);
    await clickQuizButton(quizText.next);
    await clickQuizButton(quizText.disagree);
    await clickQuizButton(quizText.see_results);
    await act(async () => {
      const link = container.querySelector('#policy-vote a[href^="/login"]');
      container.addEventListener('click', event => event.preventDefault(), { once: true });
      link.click();
    });
    mockUser = { id: 17 };
    await render();
    expect(mockVote).not.toHaveBeenCalled();
    mockVote.mockResolvedValueOnce({ data: {} }).mockRejectedValueOnce(new Error('offline'));
    await clickQuizButton(quizText.save);
    expect(container.querySelector('#policy-vote [role="alert"]').textContent).toBe(quizText.save_error);
    await clickQuizButton(quizText.save);
    expect(mockVote.mock.calls.map(([id, value]) => [id, value])).toEqual([[9, 1], [10, -1], [10, -1]]);
    expect(container.querySelector('#policy-vote [role="status"]')).toBeTruthy();
    expect(sessionStorage.length).toBe(0);
  });

  test('caps a round at ten questions and preserves balanced server order with one request', async () => {
    mockPositions.mockResolvedValueOnce({ data: {
      positions: [policy(1, 'First'), policy(13, 'Different topic', 2, 2), ...Array.from({ length: 10 }, (_, index) => policy(index + 2, 'Proposal ' + (index + 2), index + 3, 3))],
      pagination: { pages: 8 },
    } });
    await render();
    const card = container.querySelector('#policy-vote');
    expect(card.querySelector('progress').max).toBe(10);
    expect(mockPositions).toHaveBeenCalledTimes(1);
    expect(mockPositions).toHaveBeenCalledWith(expect.objectContaining({ countryCode: 'GR', pool: 'quiz', sort: 'shuffle' }));
    await clickQuizButton(quizText.skip);
    expect(card.textContent).toContain('Different topic');
    for (let index = 1; index < 10; index += 1) await clickQuizButton(quizText.skip);
    expect(card.textContent).toContain(quizText.results);
    expect(card.querySelector('a[href^="/register?"]')).toBeNull();
  });
  test('keeps guest rounds separate when changing the directory country', async () => {
    mockPositions.mockResolvedValueOnce({ data: { positions: [policy(51, 'Greek proposal')] } }).mockResolvedValueOnce({ data: { positions: [policy(52, 'Cypriot proposal', 2)] } });
    await act(async () => root.render(React.createElement(PolicyQuiz, { standalone: true })));
    await clickQuizButton(quizText.agree);
    await clickQuizButton(quizText.see_results);
    await act(async () => selectDirectoryCountry('CY'));
    expect(container.textContent).toContain('Cypriot proposal');
    expect(mockPositions).toHaveBeenLastCalledWith(expect.objectContaining({ countryCode: 'CY' }));
    await act(async () => selectDirectoryCountry('GR'));
    expect(container.textContent).toContain(quizText.results);
    expect(container.textContent).toContain('Greek proposal');
    expect(mockPositions).toHaveBeenCalledTimes(2);
    expect(mockVote).not.toHaveBeenCalled();
  });
  test('guests can accumulate results across rounds without repeating or posting answers', async () => {
    mockPositions.mockResolvedValueOnce({ data: { positions: [policy(61, 'First'), policy(62, 'Second', 1, 2)] } });
    mockPositions.mockResolvedValueOnce({ data: { positions: [policy(61, 'First'), policy(63, 'Third', 1, 3)] } });
    mockPositions.mockResolvedValueOnce({ data: { positions: [] } });
    await act(async () => root.render(React.createElement(PolicyQuiz, { standalone: true })));
    await clickQuizButton(quizText.agree);
    await clickQuizButton(quizText.next);
    await clickQuizButton(quizText.disagree);
    await clickQuizButton(quizText.see_results);
    expect(container.querySelectorAll('li strong')).toHaveLength(0);
    await clickQuizButton(quizText.continue_round);
    expect(mockPositions).toHaveBeenLastCalledWith(expect.objectContaining({ excludePositionIds: '161,162' }));
    expect(container.textContent).toContain('Third');
    await clickQuizButton(quizText.agree);
    await clickQuizButton(quizText.see_results);
    expect([...container.querySelectorAll('li strong')].map(node => node.textContent)).toEqual(['67%']);
    expect(mockVote).not.toHaveBeenCalled();
    await clickQuizButton(quizText.continue_round);
    expect(container.textContent).toContain(quizText.no_more_round_questions);
    expect([...container.querySelectorAll('li strong')].map(node => node.textContent)).toEqual(['67%']);
    await act(async () => {
      const link = container.querySelector('#policy-vote a[href^="/login"]');
      link.addEventListener('click', event => event.preventDefault(), { once: true });
      link.click();
    });
    mockUser = { id: 17 };
    await act(async () => root.render(React.createElement(PolicyQuiz, { standalone: true })));
    await clickQuizButton(quizText.save);
    expect(mockVote.mock.calls.map(([id, value]) => [id, value])).toEqual([[61, 1], [62, -1], [63, 1]]);
  });
  test('agreement requires three distinct decided positions across two categories', async () => {
    const first = policy(51, 'One policy', 1, 1);
    const replies = [
      { policy: first, value: 1 }, { policy: first, value: 1 },
      { policy: policy(52, 'Second policy', 1, 2), value: -1 },
      { policy: policy(53, 'Third policy', 1, 1), value: 1 },
      { policy: policy(54, 'Undecided policy', 1, 3), value: 2 },
      { policy: policy(55, 'Only policy', 2, 1), value: 1 },
      ...[56, 57, 58].map(id => ({ policy: policy(id, 'Same category ' + id, 3, 1), value: 1 })),
      { policy: { ...policy(59, 'Community suggestion', 2, 2), attribution: 'community' }, value: 1 },
    ];
    await act(async () => root.render(React.createElement(PartyAgreementResults, { answers: replies })));
    expect([...container.querySelectorAll('li strong')].map(node => node.textContent)).toEqual(['67%']);
    expect(container.textContent.match(new RegExp(quizText.limited_evidence.replace(/[.*+?^{}()|[\]\\]/g, '\\$&'), 'g'))).toHaveLength(2);
    expect(container.textContent).not.toContain('Community suggestion');
    expect(container.querySelectorAll('a[href="/positions/151"]')).toHaveLength(1);
  });
  test('preserves featured-poll audience settings', async () => {
    mockGet.mockResolvedValue({ success: true, data: { ...payload, featuredPoll: { title: 'Members poll' }, homepageSettings: { featuredPoll: { enabled: true, audience: 'registered' } } } });
    await render();
    expect(container.querySelector('#policy-vote').closest('section').textContent).not.toContain('Members poll');
    mockUser = { id: 1, username: 'member' };
    await render();
    expect(container.querySelector('#policy-vote').closest('section').textContent).toContain('Members poll');
  });
  test('shows a loading failure instead of silently rendering an empty response', async () => {
    mockGet.mockResolvedValue({ success: false, message: 'Homepage unavailable' });
    await render();
    expect(container.querySelector('[role="alert"]')).toBeTruthy();
    expect(container.textContent).toContain('Σφάλμα φόρτωσης');
  });

  test('retries only a failed section and retains successful content', async () => {
    mockGet.mockResolvedValueOnce({ success: true, data: payload, errors: { polls: 'unavailable' } });
    await render();
    expect(container.querySelectorAll('[role="alert"]')).toHaveLength(1);
    expect(container.textContent).toContain('Local news');
    mockGet.mockResolvedValueOnce({ success: true, data: { polls: [{ id: 9, title: 'Recovered poll' }] }, errors: {} });
    await act(async () => container.querySelector('[role="alert"] button').click());
    expect(mockGet).toHaveBeenLastCalledWith(undefined, ['polls']);
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.textContent).toContain('Recovered poll');
    expect(container.textContent).toContain('Local news');
  });

  test('keeps other errors after recovering from a network failure', async () => {
    mockGet.mockRejectedValueOnce(new Error('offline'));
    await render();
    expect(container.querySelector('[data-testid="territory-map"]')).toBeTruthy();
    const failedSections = Array.from(container.querySelectorAll('[role="alert"]')).map(alert => alert.closest('section'));
    const pollsSection = failedSections.find(section => section.getAttribute('aria-label') === require('../messages/el.json').home.top_polls_title);
    mockGet.mockResolvedValueOnce({ success: true, data: { polls: [] }, errors: {} });
    await act(async () => pollsSection.querySelector('[role="alert"] button').click());
    expect(pollsSection.querySelector('[role="alert"]')).toBeNull();
    for (const section of failedSections.filter(section => section !== pollsSection)) expect(section.querySelector('[role="alert"]')).toBeTruthy();
  });

  test('discards a previous account response and clears private content on logout', async () => {
    let resolveOld;
    mockUser = { id: 7 };
    mockGet.mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve; }));
    await render();
    mockPositions.mockReset().mockResolvedValue({ data: { positions: [] } });
    mockUser = null;
    await render();
    await act(async () => resolveOld({ success: true, data: { suggestions: [{ id: 1, title: 'Private proposal' }] } }));
    expect(container.textContent).not.toContain('Private proposal');
    expect(container.textContent).toContain('Public sample proposal');
  });

  test('loads successfully in React Strict Mode', async () => {
    await act(async () => root.render(React.createElement(React.StrictMode, null, React.createElement(Home))));
    expect(container.textContent).toContain('Local news');
  });

  test('overlapping section retries retain both recovered results', async () => {
    mockGet.mockResolvedValueOnce({ success: true, data: payload, errors: { polls: 'unavailable', suggestions: 'unavailable' } });
    await render();
    let resolveFirst;
    mockGet.mockReturnValueOnce(new Promise(resolve => { resolveFirst = resolve; }));
    await act(async () => container.querySelector('[role="alert"] button').click());
    mockGet.mockResolvedValueOnce({ success: true, data: { polls: [{ id: 1, title: 'Latest poll' }], suggestions: [{ id: 2, title: 'Recovered suggestion' }] } });
    await act(async () => container.querySelector('[role="alert"] button').click());
    expect(mockGet).toHaveBeenLastCalledWith(undefined, ['polls', 'suggestions']);
    await act(async () => resolveFirst({ success: true, data: { polls: [{ id: 3, title: 'Stale poll' }] } }));
    expect(container.textContent).toContain('Latest poll');
    expect(container.textContent).toContain('Recovered suggestion');
    expect(container.textContent).not.toContain('Stale poll');
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });
});
