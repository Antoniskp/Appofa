/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document, HTMLInputElement */

jest.mock('@/components/map/LocationPickerMap', () => ({ onChange }) =>
  require('react').createElement('button', { type: 'button', id: 'place-pin',
    onClick: () => onChange({ lat: 38.0123456, lng: 23.75 }) }));
const React = require('react');
const { act } = require('react');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const immediateTimers = [];

beforeAll(() => {
  jest.useFakeTimers();
  global.setTimeout = (callback, delay) => {
    if (typeof callback === 'function') {
      immediateTimers.push(() => callback(delay));
    }
    return immediateTimers.length;
  };
  global.clearTimeout = () => {};
});

afterAll(() => {
  immediateTimers.splice(0, immediateTimers.length);
  jest.useRealTimers();
});

const { createRoot } = require('react-dom/client');

// Mock locationAPI
const mockLocationAPI = {
  getEntityLocations: jest.fn(() => Promise.resolve({
    success: true,
    locations: []
  })),
  link: jest.fn(() => Promise.resolve({ success: true })),
  unlink: jest.fn(() => Promise.resolve({ success: true })),
  getAll: jest.fn(() => Promise.resolve({
    success: true,
    locations: []
  })),
  getById: jest.fn(() => Promise.resolve({
    success: true,
    location: {}
  }))
};

const mockMediaAPI = {
  list: jest.fn(() => Promise.resolve({ success: true, media: [] })),
  update: jest.fn(async () => ({ success: true })),
  uploadArticleImage: jest.fn(() => Promise.resolve({
    success: true,
    media: { id: 1, url: '/uploads/media/test.webp' },
  })),
};

jest.mock('@/lib/api', () => ({
  locationAPI: mockLocationAPI,
  mediaAPI: mockMediaAPI,
  tagAPI: {
    getSuggestions: jest.fn(() => Promise.resolve({ tags: [] })),
  },
}));

jest.mock('@/lib/api/organizations', () => ({
  organizationAPI: { getAll: async () => ({ organizations: [] }) },
}));
const mockPersonSearch = jest.fn();
jest.mock('@/lib/api/persons', () => ({
  personAPI: { search: (...args) => mockPersonSearch(...args) },
}));

// Mock auth-context - default to unauthenticated viewer
const mockUseAuth = jest.fn(() => ({ user: null }));

jest.mock('@/lib/auth-context', () => ({
  useAuth: () => mockUseAuth(),
}));

const flushPromises = async () => {
  await Promise.resolve();
  while (immediateTimers.length) {
    const pending = immediateTimers.splice(0, immediateTimers.length);
    pending.forEach((callback) => callback());
  }
};

const renderComponent = async (Component, props = {}) => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(React.createElement(Component, props));
  });
  await act(async () => {
    await flushPromises();
  });

  return { container, root };
};

describe('ArticleForm Component', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    jest.clearAllMocks();
    mockUseAuth.mockReturnValue({ user: null });
  });

  test('renders form in create mode (article=null)', async () => {
    const ArticleForm = require('../components/articles/ArticleForm').default;
    const onSubmit = jest.fn();
    const onCancel = jest.fn();

    const { container, root } = await renderComponent(ArticleForm, {
      article: null,
      onSubmit,
      onCancel,
      isSubmitting: false,
      submitError: ''
    });

    // Check that form fields are rendered
    expect(container.querySelector('input[name="title"]')).toBeTruthy();
    expect(container.querySelector('textarea[name="content"]')).toBeTruthy();
    expect(container.querySelector('input[name="summary"]')).toBeTruthy();
    expect(container.querySelector('select[name="type"]')).toBeTruthy();
    expect(container.querySelector('select[name="status"]')).toBeTruthy();

    expect(container.querySelector('button[type="submit"]').textContent).toBe('Αποθήκευση προσχεδίου');

    // Check that location info message is shown (create mode)
    expect(container.textContent).toContain('Οι τοποθεσίες μπορούν να προστεθούν μετά τη δημιουργία του άρθρου');

    await act(async () => {
      root.unmount();
    });
  });

  test('an invitation can start an editable analysis draft', async () => {
    const ArticleForm = require('../components/articles/ArticleForm').default;
    const { container, root } = await renderComponent(ArticleForm, { initialType: 'analysis' });
    const type = container.querySelector('select[name="type"]');
    expect(type.value).toBe('analysis');
    expect(type.disabled).toBe(false);
    expect(container.querySelector('select[name="status"]').value).toBe('draft');
    await act(async () => root.unmount());
  });

  test('the news creation form fixes the type and submits unapproved news for review', async () => {
    const ArticleForm = require('../components/articles/ArticleForm').default;
    const onSubmit = jest.fn();
    const { container, root } = await renderComponent(ArticleForm, { fixedType: 'news', onSubmit });

    const type = container.querySelector('select[name="type"]');
    expect(type.value).toBe('news');
    expect(type.disabled).toBe(true);
    expect([...container.querySelector('select[name="status"]').options].map(option => option.value)).toEqual(['draft']);
    expect(container.querySelector('button[type="submit"]').textContent).toBe('Υποβολή για έγκριση');
    const scenePhotos = container.querySelector('input[name="hasScenePhotos"]');
    expect(scenePhotos.checked).toBe(false);
    await act(async () => scenePhotos.click());
    await act(async () => container.querySelector('button[aria-controls^="article-map-"]').click());
    await act(async () => container.querySelector('#place-pin').click());
    await act(async () => {
      container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ type: 'news', status: 'draft', mapLat: 38.012346, mapLng: 23.75, hasScenePhotos: true }));
    await act(async () => root.unmount());
  });

  test.each(['news', 'video'])('%s editors can search for a person and remove an existing company link', async (type) => {
    const ArticleForm = require('../components/articles/ArticleForm').default;
    const onSubmit = jest.fn();
    mockPersonSearch.mockResolvedValue({
      data: { users: [{ id: 21, slug: 'maria-riga', firstNameNative: 'Maria', lastNameNative: 'Riga' }] },
    });
    const { container, root } = await renderComponent(ArticleForm, {
      article: {
        id: 1,
        type,
        title: 'Changes to the island ferry routes',
        linkedOrganizations: [{ id: 17, name: 'Island Ferries', slug: 'island-ferries' }],
      },
      onSubmit,
    });

    expect(container.querySelector('input[name^="linked-news-"]')).toBeNull();
    const input = container.querySelector('input[role="combobox"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '@Maria Riga');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(flushPromises);
    expect(mockPersonSearch).toHaveBeenCalledWith({ countryCode: 'GR', search: 'Maria Riga', limit: 8 });

    const buttons = [...container.querySelectorAll('[role="option"], [role="group"] button')];
    await act(async () => {
      buttons.find((button) => button.textContent.includes('Maria Riga')).click();
      buttons.find((button) => button.textContent.includes('Island Ferries')).click();
    });
    await act(async () => {
      container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ personIds: [21], organizationIds: [] }));
    await act(async () => root.unmount());
  });

  test('renders form in edit mode (article provided)', async () => {
    const ArticleForm = require('../components/articles/ArticleForm').default;
    const onSubmit = jest.fn();
    const onCancel = jest.fn();

    const article = {
      id: 1,
      title: 'Test Article',
      content: 'Test content',
      summary: 'Test summary',
      type: 'articles',
      category: 'Γενικά',
      tags: ['tag1', 'tag2'],
      status: 'draft'
    };

    const { container, root } = await renderComponent(ArticleForm, {
      article,
      onSubmit,
      onCancel,
      isSubmitting: false,
      submitError: ''
    });

    // Check that form fields are pre-filled
    expect(container.querySelector('input[name="title"]').value).toBe('Test Article');
    expect(container.querySelector('textarea[name="content"]').value).toBe('Test content');
    expect(container.querySelector('input[name="summary"]').value).toBe('Test summary');
    expect(container.querySelector('select[name="type"]').value).toBe('articles');

    // Check that save button is shown
    expect(container.textContent).toContain('Αποθήκευση');

    // Check that location selector section is shown (edit mode)
    // Note: The actual selector might not render due to mocked API, but the section should be present
    expect(container.textContent).toContain('Τοποθεσίες');

    await act(async () => {
      root.unmount();
    });
  });

  test('calls onSubmit with form data when submitted', async () => {
    const ArticleForm = require('../components/articles/ArticleForm').default;
    const onSubmit = jest.fn();
    const onCancel = jest.fn();

    const { container, root } = await renderComponent(ArticleForm, {
      article: null,
      onSubmit,
      onCancel,
      isSubmitting: false,
      submitError: ''
    });

    const form = container.querySelector('form');
    
    // Fill in required fields
    const titleInput = container.querySelector('input[name="title"]');
    const contentTextarea = container.querySelector('textarea[name="content"]');
    
    await act(async () => {
      titleInput.value = 'New Article';
      titleInput.dispatchEvent(new Event('change', { bubbles: true }));
      contentTextarea.value = 'New content';
      contentTextarea.dispatchEvent(new Event('change', { bubbles: true }));
    });

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await flushPromises();
    });

    // Verify onSubmit was called
    expect(onSubmit).toHaveBeenCalled();

    await act(async () => {
      root.unmount();
    });
  });

  test('calls onCancel when cancel button is clicked', async () => {
    const ArticleForm = require('../components/articles/ArticleForm').default;
    const onSubmit = jest.fn();
    const onCancel = jest.fn();

    const { container, root } = await renderComponent(ArticleForm, {
      article: null,
      onSubmit,
      onCancel,
      isSubmitting: false,
      submitError: ''
    });

    const cancelButton = Array.from(container.querySelectorAll('button'))
      .find(btn => btn.textContent.includes('Ακύρωση'));

    await act(async () => {
      cancelButton.click();
      await flushPromises();
    });

    expect(onCancel).toHaveBeenCalled();

    await act(async () => {
      root.unmount();
    });
  });

  test('displays submit error when provided', async () => {
    const ArticleForm = require('../components/articles/ArticleForm').default;
    const onSubmit = jest.fn();
    const onCancel = jest.fn();
    const errorMessage = 'Failed to create article';

    const { container, root } = await renderComponent(ArticleForm, {
      article: null,
      onSubmit,
      onCancel,
      isSubmitting: false,
      submitError: errorMessage
    });

    expect(container.textContent).toContain(errorMessage);

    await act(async () => {
      root.unmount();
    });
  });

  test('disables submit button when isSubmitting is true', async () => {
    const ArticleForm = require('../components/articles/ArticleForm').default;
    const onSubmit = jest.fn();
    const onCancel = jest.fn();

    const { container, root } = await renderComponent(ArticleForm, {
      article: null,
      onSubmit,
      onCancel,
      isSubmitting: true,
      submitError: ''
    });

    const submitButton = Array.from(container.querySelectorAll('button'))
      .find(btn => btn.textContent.includes('Δημιουργία...'));

    expect(submitButton).toBeTruthy();
    expect(submitButton.disabled).toBe(true);

    await act(async () => {
      root.unmount();
    });
  });

  test('type and status selects do not render placeholder option', async () => {
    const ArticleForm = require('../components/articles/ArticleForm').default;
    const onSubmit = jest.fn();
    const onCancel = jest.fn();

    const { container, root } = await renderComponent(ArticleForm, {
      article: null,
      onSubmit,
      onCancel,
      isSubmitting: false,
      submitError: ''
    });

    const typeSelect = container.querySelector('select[name="type"]');
    const statusSelect = container.querySelector('select[name="status"]');

    // Neither select should have an empty-value placeholder option
    const typeEmptyOption = Array.from(typeSelect.options).find(o => o.value === '');
    const statusEmptyOption = Array.from(statusSelect.options).find(o => o.value === '');
    expect(typeEmptyOption).toBeUndefined();
    expect(statusEmptyOption).toBeUndefined();

    // Default values should be valid (non-empty)
    expect(typeSelect.value).toBe('personal');
    expect(statusSelect.value).toBe('draft');

    await act(async () => {
      root.unmount();
    });
  });

  test('banner image URL input accepts relative paths', async () => {
    const ArticleForm = require('../components/articles/ArticleForm').default;
    const onSubmit = jest.fn();
    const onCancel = jest.fn();

    const { container, root } = await renderComponent(ArticleForm, {
      article: null,
      onSubmit,
      onCancel,
      isSubmitting: false,
      submitError: ''
    });

    await act(async () => container.querySelector('section button').click());
    const bannerInput = document.querySelector('input[name="bannerImageUrl"]');
    
    // Verify input type is "text" not "url" to allow relative paths
    expect(bannerInput.type).toBe('text');
    
    // Verify placeholder suggests both URLs and relative paths
    expect(bannerInput.placeholder).toContain('https://');
    expect(bannerInput.placeholder).toContain('/images/');

    await act(async () => {
      root.unmount();
    });
  });

  test('approved checkbox is NOT shown for regular viewers', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 1, role: 'viewer' } });
    const ArticleForm = require('../components/articles/ArticleForm').default;

    const { container, root } = await renderComponent(ArticleForm, {
      article: null,
      onSubmit: jest.fn(),
      onCancel: jest.fn(),
      isSubmitting: false,
      submitError: ''
    });

    expect(container.querySelector('input[name="approved"]')).toBeNull();

    await act(async () => { root.unmount(); });
  });

  test('an admin can set breaking priority while publishing approved news', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 1, role: 'admin' } });
    const onSubmit = jest.fn();
    const { container, root } = await renderComponent(require('../components/articles/ArticleForm').default, {
      fixedType: 'news', onSubmit,
    });
    const priority = () => container.querySelector('select[name="newsPriority"]');
    expect(priority()).toBeNull();
    await act(async () => container.querySelector('input[name="approved"]').click());
    const select = async (control, value) => act(async () => {
      control.value = value;
      control.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await select(container.querySelector('select[name="status"]'), 'published');
    await select(priority(), 'breaking');
    await act(async () => {
      container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ newsPriority: 'breaking', priorityHours: 2 }));
    await act(async () => root.unmount());
  });

  test('approved checkbox is shown for admin users', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 1, role: 'admin' } });
    const ArticleForm = require('../components/articles/ArticleForm').default;

    const { container, root } = await renderComponent(ArticleForm, {
      article: null,
      onSubmit: jest.fn(),
      onCancel: jest.fn(),
      isSubmitting: false,
      submitError: ''
    });

    const approvedCheckbox = container.querySelector('input[name="approved"]');
    expect(approvedCheckbox).toBeTruthy();
    expect(approvedCheckbox.type).toBe('checkbox');
    expect(container.textContent).toContain('Εγκεκριμένο');

    await act(async () => { root.unmount(); });
  });

  test('approved checkbox is shown for moderator users', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 2, role: 'moderator' } });
    const ArticleForm = require('../components/articles/ArticleForm').default;

    const { container, root } = await renderComponent(ArticleForm, {
      article: null,
      onSubmit: jest.fn(),
      onCancel: jest.fn(),
      isSubmitting: false,
      submitError: ''
    });

    const approvedCheckbox = container.querySelector('input[name="approved"]');
    expect(approvedCheckbox).toBeTruthy();
    expect(approvedCheckbox.type).toBe('checkbox');

    await act(async () => { root.unmount(); });
  });

  test('banner image upload controls are shown for article media managers', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 3, role: 'editor' } });
    const ArticleForm = require('../components/articles/ArticleForm').default;

    const { container, root } = await renderComponent(ArticleForm, {
      article: null,
      onSubmit: jest.fn(),
      onCancel: jest.fn(),
      isSubmitting: false,
      submitError: ''
    });

    expect(container.textContent).toContain('Ανέβασμα φωτογραφίας');
    expect(mockMediaAPI.list).not.toHaveBeenCalled();
    await act(async () => container.querySelector('section button').click());
    await act(flushPromises);
    expect(document.querySelector('[role="dialog"]')).toBeTruthy();
    expect(container.querySelector('input[type="file"]')).toBeTruthy();
    expect(mockMediaAPI.list).toHaveBeenCalledWith(expect.objectContaining({ usageType: 'article_cover', shared: 'true', limit: 12, search: undefined }));

    await act(async () => { root.unmount(); });
  });

  test('previews a library photo before applying metadata and clears the whole selection', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 3, role: 'editor' } });
    mockMediaAPI.list.mockResolvedValueOnce({ media: [{
      id: 42, url: '/uploads/42.webp', altText: 'Sky', caption: 'Blue sky', credit: 'Editor',
    }], quota: { usedBytes: 2, totalBytes: 10 } });
    const { container, root } = await renderComponent(require('../components/articles/ArticleForm').default, {
      article: null, onSubmit: jest.fn(), onCancel: jest.fn(),
    });
    const click = async element => act(async () => element.click());
    await click(container.querySelector('section button'));
    await act(flushPromises);
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog.querySelector('progress').value).toBe(2);
    await click(dialog.querySelector('[aria-pressed="false"]'));
    expect(container.querySelector('[name="coverImageId"]').value).toBe('');
    const preview = dialog.querySelector('aside img');
    Object.defineProperties(preview, { naturalWidth: { value: 1600 }, naturalHeight: { value: 900 } });
    const canvas = jest.spyOn(window.HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    await act(async () => preview.dispatchEvent(new window.Event('load')));
    canvas.mockRestore();
    await click(Array.from(dialog.querySelectorAll('button')).find(b => b.textContent === 'Χρήση εικόνας'));
    expect(container.querySelector('[name="coverImageId"]').value).toBe('42');
    expect(container.querySelector('[name="bannerImageAltText"]').value).toBe('Sky');
    expect(container.querySelector('[name="bannerImageCaption"]').value).toBe('Blue sky');
    expect(container.querySelector('[name="bannerImageCredit"]').value).toBe('Editor');
    await click(Array.from(container.querySelectorAll('button')).find(b => b.textContent === 'Αφαίρεση'));
    expect(container.querySelector('[name="coverImageId"]').value).toBe('');
    expect(container.querySelector('[name="bannerImageCredit"]')).toBeNull();
    await act(async () => root.unmount());
  });

  test('drops an image, saves its library credit and pre-fills the article', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 3, role: 'editor' } });
    const { container, root } = await renderComponent(require('../components/articles/ArticleForm').default, {
      article: null, onSubmit: jest.fn(), onCancel: jest.fn(),
    });
    const file = new window.File(['photo'], 'test.jpg', { type: 'image/jpeg' });
    const drop = new window.Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: { files: [file] } });
    await act(async () => container.querySelector('section button').dispatchEvent(drop));
    await act(flushPromises);
    expect(mockMediaAPI.uploadArticleImage).toHaveBeenCalledWith(file, {});
    const dialog = document.querySelector('[role="dialog"]');
    const preview = dialog.querySelector('aside img');
    Object.defineProperties(preview, { naturalWidth: { value: 1600 }, naturalHeight: { value: 900 } });
    const canvas = jest.spyOn(window.HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    await act(async () => preview.dispatchEvent(new window.Event('load')));
    canvas.mockRestore();
    const credit = dialog.querySelector('[name="library-credit"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(credit, 'Photographer');
      credit.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await act(async () => Array.from(dialog.querySelectorAll('button')).find(b => b.textContent === 'Χρήση εικόνας').click());
    expect(mockMediaAPI.update).toHaveBeenCalledWith(1, expect.objectContaining({ credit: 'Photographer' }));
    expect(container.querySelector('[name="bannerImageCredit"]').value).toBe('Photographer');
    await act(async () => root.unmount());
  });

  test('banner image upload controls are hidden for regular viewers', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 4, role: 'viewer' } });
    const ArticleForm = require('../components/articles/ArticleForm').default;

    const { container, root } = await renderComponent(ArticleForm, {
      article: null,
      onSubmit: jest.fn(),
      onCancel: jest.fn(),
      isSubmitting: false,
      submitError: ''
    });

    expect(container.textContent).not.toContain('Upload photo');
    expect(container.querySelector('input[type="file"]')).toBeNull();
    expect(mockMediaAPI.list).not.toHaveBeenCalled();

    await act(async () => { root.unmount(); });
  });

  test('approved checkbox is pre-checked when article is already approved', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 1, role: 'admin' } });
    const ArticleForm = require('../components/articles/ArticleForm').default;

    const article = {
      id: 5,
      title: 'Approved Article',
      content: 'Some content',
      summary: '',
      type: 'news',
      status: 'published',
      tags: [],
      newsApprovedAt: '2024-01-01T00:00:00.000Z',
      newsApprovedBy: 1,
    };

    const { container, root } = await renderComponent(ArticleForm, {
      article,
      onSubmit: jest.fn(),
      onCancel: jest.fn(),
      isSubmitting: false,
      submitError: ''
    });

    const approvedCheckbox = container.querySelector('input[name="approved"]');
    expect(approvedCheckbox).toBeTruthy();
    expect(approvedCheckbox.checked).toBe(true);

    await act(async () => { root.unmount(); });
  });

  test('approved checkbox is unchecked when article is not approved', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 1, role: 'admin' } });
    const ArticleForm = require('../components/articles/ArticleForm').default;

    const article = {
      id: 6,
      title: 'Unapproved Article',
      content: 'Some content',
      summary: '',
      type: 'news',
      status: 'draft',
      tags: [],
      newsApprovedAt: null,
    };

    const { container, root } = await renderComponent(ArticleForm, {
      article,
      onSubmit: jest.fn(),
      onCancel: jest.fn(),
      isSubmitting: false,
      submitError: ''
    });

    const approvedCheckbox = container.querySelector('input[name="approved"]');
    expect(approvedCheckbox).toBeTruthy();
    expect(approvedCheckbox.checked).toBe(false);

    await act(async () => { root.unmount(); });
  });
});
