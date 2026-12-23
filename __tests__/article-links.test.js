const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const articleLinks = require('@/lib/utils/articleLinks').default;
const articleContents = require('@/lib/utils/articleContents').default;
const ArticleLinkCards = require('@/components/articles/ArticleLinkCards').default;

jest.mock('next-intl', () => ({
  useTranslations: () => key => require('../messages/el.json').articles.linkedContent[key],
}));

async function render(content) {
  const { default: Markdown } = await import('react-markdown');
  const { default: gfm } = await import('remark-gfm');
  return renderToStaticMarkup(React.createElement(Markdown, {
    remarkPlugins: [gfm],
    rehypePlugins: [articleContents, [articleLinks, { articleId: 702 }]],
    components: {
      'article-toc': () => null,
      'article-links': ({ node }) => React.createElement(ArticleLinkCards, { links: node.data.links }),
    },
  }, content));
}

test('places the suggestion and both polls after the complete story, preserving inline links', async () => {
  const html = await render(`## Έρευνα

[Η **πρόταση**](https://appofasi.gr/suggestions/49)

## Ψηφοφορίες

- [Λογοδοσία](https://appofasi.gr/polls/95)
- [Αποπληρωμή](/polls/96-title#vote)
- [Ξανά](/polls/95-other?x=1)

Τέλος`);
  const [story, cards] = html.split('<section');
  expect(story).toContain('Τέλος');
  expect(story).toContain('https://appofasi.gr/suggestions/49');
  expect(cards.match(/href="[^"]+"/g)).toEqual([
    'href="/suggestions/49"', 'href="/polls/95"', 'href="/polls/96-title#vote"',
  ]);
  expect(cards).toContain('Η πρόταση');
  expect(cards).toContain('Ψηφοφορία');
});

test('handles bare URLs, aliases and civic questions without needing headings', async () => {
  const html = await render('https://appofasi.gr/news/42-news\n\n[Story](/articles/42) [Other](/articles/1) https://www.appofasi.gr/civic-questions/5');
  const cards = html.split('<section')[1];
  expect(cards.match(/<li/g)).toHaveLength(3);
  expect(cards).toContain('Story');
  expect(cards).toContain('#5');
});

test('omits the section for external, self, edit, media and code links', async () => {
  const html = await render([
    'https://appofasi.gr.example.org/polls/2', '[self](/news/702-title)',
    '[self](/articles/702)', '[edit](/suggestions/2/edit)', '[index](/polls)',
    '[video](/articles/3)', '![image](/news/4)', '`https://appofasi.gr/polls/5`',
  ].join('\n\n'));
  expect(html).not.toContain('<section');
});
