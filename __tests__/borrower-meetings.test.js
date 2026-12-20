/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document */
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const Planner = require('../app/funds/MeetingPlanner').default;
const { borrowerMeeting } = require('../lib/calendar/borrowerMeeting');
const { priorities } = require('../lib/borrowers.json');

jest.mock('@/lib/auth-context', () => ({ useAuth: () => ({ user: { id: 1 } }) }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

test.each(['el', 'en', 'ro'])('meeting drafts contain only translated agenda text in %s', locale => {
  const messages = require('../messages/calendar/' + locale + '.json');
  const translate = key => key.split('.').reduce((obj, field) => obj[field], messages);
  for (const goal of priorities) {
    const draft = borrowerMeeting(translate, goal);
    expect(draft.title).toBeTruthy();
    expect(draft.title.length).toBeLessThanOrEqual(200);
    expect(draft.items.every(Boolean)).toBe(true);
    expect(draft.description).toContain(messages.meetingPrivacy);
  }
  expect(borrowerMeeting(translate, 'unknown')).toBeNull();
  expect(borrowerMeeting(translate, ['petition'])).toBeNull();
});

test('planner only passes the chosen template and has a manual copy fallback', async () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(React.createElement(Planner)));
    await act(async () => container.querySelectorAll('button')[2].click());
    expect(container.querySelector('a').getAttribute('href')).toBe('/events/new?category=borrowers&agenda=petition');
    await act(async () => container.querySelectorAll('button')[3].click());
    expect(container.querySelector('textarea').value).toContain('meetings.petitionTask');
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
