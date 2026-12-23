const site = new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://appofasi.gr');
const origins = new Set([site.origin, 'https://appofasi.gr', 'https://www.appofasi.gr']);

function linkText(node) {
  if (node.type === 'text') return node.value;
  if (node.tagName === 'img') return node.properties.alt || '';
  return (node.children || []).map(linkText).join('');
}

function destination(href, articleId) {
  if (!href || !/^(?:https?:\/\/|\/(?!\/))/i.test(href)) return null;
  let url;
  try { url = new URL(href, site); } catch { return null; }
  if (!origins.has(url.origin) || url.username || url.password) return null;
  const match = url.pathname.match(/^\/(articles|news|polls|suggestions|civic-questions)\/([1-9]\d*)(?:-([^/]+))?\/?$/);
  if (!match) return null;
  const [, type, id, slug] = match;
  const entity = type === 'news' ? 'articles' : type;
  if (entity === 'articles' && id === String(articleId)) return null;
  let fallback = '#' + id;
  if (slug) {
    try { fallback = decodeURIComponent(slug).replace(/-/g, ' '); } catch { return null; }
  }
  return { type, key: entity + '/' + id, href: url.pathname + url.search + url.hash, fallback };
}

// Use only what the author linked. No requests for private data or extra page views.
export default function articleLinks({ articleId }) {
  return tree => {
    const links = new Map();
    function visit(node) {
      if (node.tagName === 'a') {
        const href = node.properties.href;
        const item = destination(href, articleId);
        if (!item) return;
        const text = linkText(node).trim();
        if (/^video$/i.test(text)) return;
        const title = text === href || /^(?:https?:\/\/|www\.)/i.test(text) ? '' : text;
        const previous = links.get(item.key);
        if (!previous) links.set(item.key, { ...item, title });
        else if (!previous.title && title) previous.title = title;
        return;
      }
      node.children?.forEach(visit);
    }
    visit(tree);
    if (links.size) tree.children.push({
      type: 'element', tagName: 'article-links', properties: {}, children: [],
      data: { links: [...links.values()] },
    });
  };
}
