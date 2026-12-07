const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

jest.mock('next/link', () => {
  return function MockLink({ href, children, className }) {
    return React.createElement('a', { href, className }, children);
  };
});

const ArticleTaxonomyPills = require('../components/articles/ArticleTaxonomyPills').default;
const {
  buildTaxonomyHref,
  getArticleTypeHref,
} = require('../lib/utils/taxonomyLinks');
const { findNewsCategoryBySlug } = require('../lib/utils/newsCategories');

describe('Article taxonomy pill links', () => {
  test('links analysis badges and categories to the dedicated listing', () => {
    const html = renderToStaticMarkup(React.createElement(ArticleTaxonomyPills, {
      article: { type: 'analysis', category: 'Economy' },
    }));
    expect(html).toContain('href="/analyses"');
    expect(html).toContain('href="/analyses?category=Economy"');
    expect(html).toContain('Ανάλυση');
  });
  test('renders type, category, and tag pills as anchors with expected hrefs', () => {
    const html = renderToStaticMarkup(
      React.createElement(ArticleTaxonomyPills, {
        article: {
          type: 'news',
          category: 'Κόσμος',
          tags: ['Ελλάδα', 'Εκλογές'],
        },
        size: 'md',
      }),
    );

    expect(html).toContain('href="/news"');
    expect(html).toContain(`href="/news/category/${encodeURIComponent('κόσμος')}"`);
    expect(html).toContain('href="/topics/%CE%B5%CE%BB%CE%BB%CE%AC%CE%B4%CE%B1"');
    expect(html).toContain('href="/topics/%CE%B5%CE%BA%CE%BB%CE%BF%CE%B3%CE%AD%CF%82"');
    expect(html).toContain('Νέα');
    expect(html).toContain('Κόσμος');
    expect(html).toContain('Ελλάδα');
    expect(html).toContain('Εκλογές');
  });

  test('builds personal article type links to filtered articles page', () => {
    expect(getArticleTypeHref('personal')).toBe('/articles?type=personal');
    expect(buildTaxonomyHref('/polls', 'category', 'Economy')).toBe('/polls?category=Economy');
    expect(buildTaxonomyHref('/news', 'category', 'Former section')).toBe('/news?category=Former+section');
    expect(buildTaxonomyHref('/polls', 'tag', 'Tax reform')).toBe('/topics/tax-reform');
  });

  test('resolves Greek category segments in both forms returned by the router', () => {
    expect(findNewsCategoryBySlug('ελλάδα')?.value).toBe('Ελλάδα');
    expect(findNewsCategoryBySlug(encodeURIComponent('ελλάδα'))?.value).toBe('Ελλάδα');
    expect(findNewsCategoryBySlug('%invalid')).toBeUndefined();
  });
});
