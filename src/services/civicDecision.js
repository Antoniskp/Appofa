'use strict';

const { Op } = require('sequelize');
const { normalizeEnum, normalizeOptionalText } = require('../utils/validators');

const decided = ['approved', 'rejected', 'negative_opinion', 'positive_opinion', 'decided'];
const statuses = [...decided, 'pending', 'postponed', 'unknown'];

// Older questions have only a source note. Use the same narrow patterns for
// display and SQL pagination. A meeting date or agenda alone implies nothing.
const legacy = {
  approved: [
    'Εγκρίθηκε', 'Εγκρίθηκε στις %', 'Εγκρίθηκε κατά πλειοψηφία%', 'Εγκρίθηκε ομόφωνα%',
    'Ο κανονισμός εγκρίθηκε %', 'Το συμβούλιο ενέκρινε %', 'Ομόφωνη έγκριση από %',
    'Ψηφίστηκε', 'Ψηφίστηκε στις %', 'Ψηφίστηκε — %', 'Ν. % · Ψηφίστηκε στις %',
    'Ολοκλήρωση — Ν. %, ΦΕΚ %', 'Ολοκλήρωση — ψηφίστηκε %',
  ],
  rejected: ['Απορρίφθηκε', 'Απορρίφθηκε στις %', 'Απορρίφθηκε κατά πλειοψηφία%'],
  negative_opinion: ['Ομόφωνη αρνητική γνωμοδότηση στις %'],
  positive_opinion: ['Ομόφωνη θετική γνωμοδότηση στις %'],
  decided: ['Απόφαση Ολομέλειας: %'],
  pending: ['Αναμένεται απόφαση', 'Επεξεργασία στις επιτροπές · %', 'Κατατεθέν — %', 'Κατατέθηκε — %', 'Κατατεθείσα πρόταση νόμου · %'],
  postponed: ['Αναβλήθηκε', 'Αναβλήθηκε στις %'],
};
const matchers = Object.entries(legacy).flatMap(([status, patterns]) =>
  patterns.map(pattern => [status, new RegExp('^' + pattern.replaceAll('.', '\\.').replaceAll('%', '.*') + '$')]));

function decisionStage(question) {
  if (question.parliamentaryConsultation) return null;
  if (question.decisionStatus) return question.decisionStatus;
  return matchers.find(([, pattern]) => pattern.test(question.sourceStatus || ''))?.[0] || 'unknown';
}

function decisionWhere(stage) {
  const stages = stage === 'decided' ? decided : [stage];
  return {
    parliamentaryConsultation: { [Op.is]: null },
    [Op.or]: [
      { decisionStatus: { [Op.in]: stages } },
      { decisionStatus: null, [Op.or]: stages.flatMap(key =>
        legacy[key].map(pattern => ({ sourceStatus: { [Op.like]: pattern } }))) },
    ],
  };
}

function validateDecision(payload, changes, previous, role) {
  if (payload.decisionStatus !== undefined && payload.decisionStatus !== null) {
    const status = normalizeEnum(payload.decisionStatus, statuses, 'Decision status');
    if (status.error) return status;
    changes.decisionStatus = status.value;
  } else if (payload.decisionStatus === null) {
    changes.decisionStatus = null;
  }
  if (payload.decisionSummary !== undefined) {
    const summary = normalizeOptionalText(payload.decisionSummary, 'Decision summary', 3, 400);
    if (summary.error) return summary;
    changes.decisionSummary = summary.value;
  }
  if (payload.decisionDate !== undefined) {
    const date = payload.decisionDate;
    if (date !== null && (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)
      || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date)) {
      return { error: 'Invalid decision date.' };
    }
    changes.decisionDate = date;
  }

  const next = { ...previous, ...changes };
  const status = next.decisionStatus;
  if (status && status !== 'unknown' && !next.originalLink) return { error: 'An official source link is required.' };
  if (!decided.includes(status) && status !== 'postponed') {
    changes.decisionDate = null;
    changes.decisionSummary = null;
  } else if (!next.decisionSummary) {
    return { error: 'Describe the official decision.' };
  }

  // A change to the motion or evidence invalidates an earlier comparison.
  const changed = ['title', 'sourceType', 'sourceName', 'originalLink', 'officialIdentifier', 'officialTitle',
    'sourceStatus', 'decisionDate', 'decisionSummary', 'decisionStatus'].some(key => next[key] !== previous[key]);
  const votes = payload.officialVotes;
  if (votes == null) {
    if (votes === null || changed) changes.officialVotes = null;
    return {};
  }
  if (!['admin', 'moderator'].includes(role)) return { error: 'Official tallies require staff review.' };
  if (!['approved', 'rejected'].includes(status) || !next.decisionDate || !next.originalLink
    || votes.verified !== true || votes.sameMotion !== true
    || ![votes.for, votes.against, votes.abstain].every(n => Number.isInteger(n) && n >= 0 && n <= 1000000)
    || votes.for + votes.against === 0) {
    return { error: 'Confirm the official tally and that the question matches the motion.' };
  }
  changes.officialVotes = { for: votes.for, against: votes.against, abstain: votes.abstain, verified: true, sameMotion: true };
  return {};
}

module.exports = { decisionStage, decisionWhere, validateDecision };
