const { positions } = require('../../config/governmentPositions.json');

// Use the same positions as the formation editor, including for saved older teams.
const positionSlugs = new Set(positions.map(({ slug }) => slug));
const total = positionSlugs.size;

function getFormationProgress(picks) {
  const filled = new Set();
  for (const pick of picks || []) {
    if (!pick?.candidateUserId && !pick?.personName) continue;
    const slug = pick.positionSlug || pick.slug;
    if (positionSlugs.has(slug)) filled.add(slug);
  }

  return {
    filledCount: filled.size,
    total,
    percentage: total ? (filled.size / total) * 100 : 0,
    isComplete: total > 0 && filled.size === total,
  };
}

module.exports = { getFormationProgress };
