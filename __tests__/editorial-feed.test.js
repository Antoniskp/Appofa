/** @jest-environment <rootDir>/jest-jsdom-env.js */
/* global document */
const { createElement } = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { EditorialFrontPage } = require('../components/articles/EditorialFeed');

test.each(['news', 'article', 'analysis', 'video'])('%s lead fills the column beside the sidebar', type => {
  const articles = [1, 2, 3].map(id => ({ id, type, title: `Story ${id}` }));
  const feed = document.createElement('div');
  feed.innerHTML = renderToStaticMarkup(createElement(EditorialFrontPage, { articles }));
  const lead = feed.querySelector('article');
  expect(lead.classList.contains('md:self-stretch')).toBe(true);
  expect(lead.lastElementChild.classList.contains('md:grow')).toBe(true);
  expect(feed.querySelectorAll('li article')).toHaveLength(2);
  if (type === 'video') {
    expect(lead.lastElementChild.pathname).toMatch(/^\/videos\/1/);
    expect(feed.querySelector('li article a').pathname).toMatch(/^\/videos\/2/);
  }
});
