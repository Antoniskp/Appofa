/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document, window */
const { act, createElement } = require('react');
const { createRoot } = require('react-dom/client');
const { organizationAPI } = require('@/lib/api');
const PartyCabinet = require('@/components/organization/PartyCabinet').default;
jest.mock('next-intl', () => ({ useTranslations: () => key => key, useLocale: () => 'el' }));
jest.mock('@/lib/api', () => ({ organizationAPI: { getCabinet: jest.fn(), saveCabinet: jest.fn() } }));

test('representatives resume the private version, save changes and explicitly publish a partial cabinet', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  const root = createRoot(container);
  const button = text => Array.from(container.querySelectorAll('button')).find(el => el.textContent === text);
  const published = { id: 1, published: true, picks: [{ slug: 'pm', name: 'Public name' }], createdAt: new Date() };
  const current = { id: 2, published: false, picks: [{ slug: 'pm', name: 'Draft name' }] };
  const confirm = jest.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  organizationAPI.getCabinet.mockResolvedValue({ data: {
    positions: [{ slug: 'pm', title: 'Πρωθυπουργός' }, { slug: 'health', title: 'Υγεία' }], published, current,
  } });
  organizationAPI.saveCabinet.mockImplementation(async (id, { baseId, picks, publish }) => ({
    data: { id: baseId + 1, picks, published: publish, createdAt: new Date() },
  }));
  try {
    await act(async () => root.render(createElement(PartyCabinet, { canEdit: true, organizationId: 7 })));
    expect(container.textContent).toContain('Public name');
    expect(container.textContent).not.toContain('Draft name');
    await act(async () => button('cabinet_resume').click());
    expect(container.querySelector('input').value).toBe('Draft name');
    await act(async () => button('cabinet_save').click());
    expect(organizationAPI.saveCabinet).toHaveBeenCalledWith(7, { baseId: 2, picks: current.picks, publish: false });
    expect(container.textContent).toContain('Public name');
    await act(async () => button('cabinet_resume').click());
    await act(async () => button('cabinet_publish').click());
    expect(organizationAPI.saveCabinet).toHaveBeenCalledTimes(1);
    await act(async () => button('cabinet_publish').click());
    expect(organizationAPI.saveCabinet).toHaveBeenLastCalledWith(7, { baseId: 3, picks: current.picks, publish: true });
    expect(container.textContent).toContain('Draft name');
    expect(container.textContent).toContain('cabinet_vacant');
  } finally {
    confirm.mockRestore();
    await act(async () => root.unmount());
  }
});
