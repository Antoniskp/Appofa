/**
 * Human-readable labels for political spectrum positions.
 * Mirrors the ENUM used in the Organization.politicalPosition field.
 */
export const POSITION_LABELS = {
  'far-left': 'Ακροαριστερά',
  'left': 'Αριστερά',
  'center-left': 'Κεντροαριστερά',
  'center-right': 'Κεντροδεξιά',
  'right': 'Δεξιά',
  'far-right': 'Ακροδεξιά',
  'independent': 'Ανεξάρτητος',
};

/**
 * Human-readable labels for endorsement levels used in UserPoliticalAffiliation.
 */
export const ENDORSEMENT_LABELS = {
  active: 'Ενεργό μέλος',
  passive: 'Παθητικό μέλος',
  neutral: 'Συμπαθών/ούσα',
};

/**
 * Returns the Greek label for a political spectrum position value.
 * Falls back to the raw value if no label is found.
 * @param {string|null} position
 * @returns {string|null}
 */
export function formatPoliticalPosition(position) {
  if (!position) return null;
  return POSITION_LABELS[position] ?? position;
}

export function partySourceLinks({ website, description }) {
  const urlsByHost = new Map();
  for (const value of [website, ...(description?.match(/https?:\/\/[^\s<>"'«»]+/giu) || [])]) {
    if (!value) continue;
    let text = value.trim().replace(/[.,;:!?]+$/u, '');
    while (text.endsWith(')') && text.split(')').length > text.split('(').length) text = text.slice(0, -1);
    try {
      const url = new URL(text);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) continue;
      const host = url.hostname.replace(/^www\./, '');
      if (!urlsByHost.has(host)) urlsByHost.set(host, url.href);
    } catch {
      // Older party profiles can include plain-text website fields.
    }
  }
  return [...urlsByHost.values()];
}
