const COMMUNITY_EVENT_CATEGORIES = ['community', 'meeting', 'culture', 'action', 'borrowers', 'other'];
const OBSERVANCE_CATEGORIES = ['name-days', 'celebrations'];
const EVENT_CATEGORIES = [...COMMUNITY_EVENT_CATEGORIES, ...OBSERVANCE_CATEGORIES];
const CALENDAR_CATEGORIES = [...COMMUNITY_EVENT_CATEGORIES, 'benefits', 'elections', 'polls', ...OBSERVANCE_CATEGORIES];

module.exports = { EVENT_CATEGORIES, CALENDAR_CATEGORIES, OBSERVANCE_CATEGORIES };
