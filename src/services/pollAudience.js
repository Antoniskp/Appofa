const { Op } = require('sequelize');
const { MunicipalDeclaration, MunicipalityDistrictMap, User, Solution, SuggestionVote } = require('../models');
const { getAncestorLocationIds } = require('../utils/locationUtils');

const audiences = { resident: ['resident'], voter: ['voter'], both: ['resident', 'voter'] };

function settings(body, restriction, previous) {
  const local = restriction === 'locals_only';
  const legacy = previous?.voteRestriction === 'locals_only' && previous.localAudience == null;
  const localAudience = body.localAudience !== undefined ? body.localAudience
    : local ? (legacy ? null : previous?.localAudience || 'resident') : null;
  const requireModeratorVerification = body.requireModeratorVerification !== undefined
    ? body.requireModeratorVerification : local && Boolean(previous?.requireModeratorVerification);
  if (typeof requireModeratorVerification !== 'boolean'
    || (local && !(legacy && localAudience === null)
      && (typeof localAudience !== 'string' || !Object.hasOwn(audiences, localAudience)))
    || (!local && localAudience !== null) || (requireModeratorVerification && !localAudience)) {
    return { error: 'Ελέγξτε την ομάδα συμμετοχής και την απαίτηση επιβεβαίωσης.' };
  }
  return { localAudience, requireModeratorVerification };
}

// Only current declarations count. A transfer awaiting review never grants a second municipality.
// Declaring and obtaining confirmation are separate. A failed review removes confirmation only.
async function areas(userId, transaction) {
  const result = { resident: [], voter: [] };
  if (!userId) return result;
  const rows = await MunicipalDeclaration.findAll({
    where: { userId, slot: 'current' }, attributes: ['kind', 'locationId', 'status'], transaction,
  });
  for (const row of rows) {
    const ids = await getAncestorLocationIds(row.locationId, true, transaction);
    if (row.kind === 'voter') {
      const districts = await MunicipalityDistrictMap.findAll({
        where: { municipalityId: row.locationId }, attributes: ['electoralDistrictId'], transaction, limit: 2,
      });
      if (districts.length === 1) ids.push(districts[0].electoralDistrictId);
    }
    result[row.kind] = ids;
    if (row.status === 'confirmed') result[row.kind + 'Confirmed'] = ids;
  }
  return result;
}

function eligible(poll, scope) {
  return audiences[poll.localAudience]?.some(kind =>
    scope[kind + (poll.requireModeratorVerification ? 'Confirmed' : '')]?.includes(poll.locationId)) || false;
}

// Build the same test for filtering before pagination, without joining two declarations per vote.
function matching(scope) {
  const clauses = [];
  for (const kind of ['resident', 'voter']) {
    if (!scope[kind].length) continue;
    clauses.push({
      voteRestriction: 'locals_only',
      localAudience: { [Op.in]: [kind, 'both'] },
      locationId: { [Op.in]: scope[kind] },
      ...(!scope[kind + 'Confirmed'] && { requireModeratorVerification: false }),
    });
  }
  return clauses;
}

// Review and transfer operations lock the same user row. Check eligibility after acquiring it.
async function canVote(item, userId, transaction) {
  if (item.voteRestriction !== 'locals_only') return true;
  if (!userId || !item.locationId) return false;
  const user = await User.findByPk(userId, {
    attributes: ['homeLocationId', 'disabledAt'], transaction, lock: transaction.LOCK.UPDATE,
  });
  if (!user || user.disabledAt) return false;
  if (item.localAudience) return eligible(item, await areas(userId, transaction));
  return (await getAncestorLocationIds(user.homeLocationId, true, transaction)).includes(item.locationId);
}

function changesRules(current, updates) {
  return ['localAudience', 'requireModeratorVerification', 'voteRestriction', 'locationId'].some(
    key => updates[key] !== undefined && updates[key] !== current[key]);
}

// A solution shares the parent proposal's rules, including when a moderated edit is published.
async function proposalLocked(current, updates, transaction) {
  if (!changesRules(current, updates)) return false;
  const solutions = await Solution.findAll({ where: { suggestionId: current.id }, attributes: ['id'], transaction });
  return Boolean(await SuggestionVote.findOne({
    attributes: ['id'], transaction, where: { [Op.or]: [
      { targetType: 'suggestion', targetId: current.id },
      { targetType: 'solution', targetId: { [Op.in]: solutions.map(item => item.id) } },
    ] },
  }));
}

// Only a new local problem or a change to its area/type needs a declaration.
// Existing reports can still receive progress updates when their author moves.
async function canReport(userId, values, previous, transaction) {
  const type = values.type ?? previous?.type;
  const locationId = values.locationId === undefined ? previous?.locationId : values.locationId;
  if (!locationId || type !== 'problem' || (previous?.type === type && previous.locationId === locationId)) return true;
  return (await areas(userId, transaction)).resident.includes(locationId);
}

const reportError = 'Για αναφορά προβλήματος χρειάζεται δήλωση κατοικίας στην περιοχή από το προφίλ σου.';

module.exports = { canReport, reportError, settings, areas, eligible, matching, canVote, changesRules, proposalLocked };
