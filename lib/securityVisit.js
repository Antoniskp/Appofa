// Only fixed section names may appear in security logs. No slugs, tokens or query strings.
const sections = new Set([
  'login', 'register', 'verify-email', 'reset-password', 'forgot-password', 'auth',
  'profile', 'users', 'persons', 'messages', 'admin', 'locations', 'polls', 'news',
  'articles', 'suggestions', 'organizations', 'videos', 'search', 'contact', 'privacy', 'terms',
]);

function securitySection(path) {
  const clean = String(path || '').split(/[?#]/, 1)[0].replace(/^\/(el|en|ro)(?=\/)/, '');
  if (clean === '/') return '/';
  const section = clean.split('/', 2)[1];
  return sections.has(section) ? '/' + section : '/other';
}

module.exports = { securitySection };
