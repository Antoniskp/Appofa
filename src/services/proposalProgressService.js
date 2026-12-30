'use strict';

const { Suggestion, SuggestionVote, Poll, sequelize } = require('../models');
const { progressPublisher } = require('./municipalResponsePermissions');
const STAGES = ['proposal', 'support', 'insufficient', 'discussion', 'voting', 'response', 'delivery', 'completed', 'rejected'];
const fail = (status, message) => Object.assign(new Error(message), { status });

async function updateProgress(id, user, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw fail(400, 'Invalid progress update.');
  return sequelize.transaction(async (transaction) => {
    const proposal = await Suggestion.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!proposal) throw fail(404, 'Proposal not found.');
    const publisherRole = await progressPublisher(user, proposal, transaction);
    if (!publisherRole) throw fail(403, 'You do not have permission to publish progress on this proposal.');
    const previous = proposal.progress || { revision: 0, history: [] };
    if (input.revision !== previous.revision) throw fail(409, 'Progress changed. Reload before saving.');
    if (!STAGES.includes(input.stage)) throw fail(400, 'Invalid progress stage.');
    if (proposal.type === 'legislative_initiative') throw fail(400, 'Initiatives use a separate support count.');
    if (proposal.type === 'problem' && ['proposal', 'support', 'insufficient', 'voting'].includes(input.stage)) throw fail(400, 'Invalid report stage.');
    const next = { stage: input.stage };
    if (input.stage === 'support' && input.supportTarget != null && input.supportTarget !== '') {
      if (!['string', 'number'].includes(typeof input.supportTarget) || !/^[1-9]\d{0,9}$/.test(String(input.supportTarget)) || Number(input.supportTarget) > 2147483647) throw fail(400, 'Invalid support target.');
      next.supportTarget = Number(input.supportTarget);
    }
    for (const key of ['responsibleBody', 'response', 'cost', 'milestones', 'evidenceUrl', 'note']) {
      if (typeof input[key] !== 'string' || input[key].length > (key === 'responsibleBody' ? 200 : 4000)) throw fail(400, `Invalid ${key}.`);
      next[key] = input[key].trim();
    }
    if (!next.note) throw fail(400, 'Explain this progress update.');
    if (next.evidenceUrl) {
      let url;
      try { url = new URL(next.evidenceUrl); } catch { throw fail(400, 'Invalid evidence URL.'); }
      if (!['https:', 'http:'].includes(url.protocol)) throw fail(400, 'Evidence must be an HTTP or HTTPS link.');
    }
    next.responseDeadline = input.responseDeadline || null;
    if (next.responseDeadline && (typeof next.responseDeadline !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(next.responseDeadline) || !Number.isFinite(Date.parse(next.responseDeadline)) || new Date(next.responseDeadline).toISOString().slice(0, 10) !== next.responseDeadline)) throw fail(400, 'Invalid response deadline.');
    next.decisionPollId = input.decisionPollId ? Number(input.decisionPollId) : null;
    if (next.decisionPollId !== null && (!Number.isSafeInteger(next.decisionPollId) || next.decisionPollId < 1)) throw fail(400, 'Invalid poll ID.');
    if (next.decisionPollId) {
      const poll = await Poll.findByPk(next.decisionPollId, { transaction });
      if (!poll || poll.visibility !== 'public' || poll.organizationId || poll.locationId !== proposal.locationId) throw fail(400, 'Link a public, non-organization poll for the same location.');
      if (poll.creatorId !== user.id && user.role !== 'admin') throw fail(403, 'Link a poll you manage.');
    }
    if (next.stage === 'voting' && !next.decisionPollId) throw fail(400, 'Link a consultation before opening the voting stage.');
    const awaiting = proposal.type !== 'problem' && next.stage === 'response' && next.responseDeadline && next.responsibleBody && !next.response;
    if (!awaiting && ['response', 'delivery', 'completed', 'rejected'].includes(next.stage) && (!next.responsibleBody || !next.response)) throw fail(400, 'Provide the responsible body and its response.');
    if (next.stage === 'delivery' && !next.milestones) throw fail(400, 'Provide delivery milestones.');
    const repairPhotos = (proposal.photos || []).filter(photo => photo.kind === 'repair');
    if (next.stage === 'completed' && !next.evidenceUrl && !repairPhotos.length) throw fail(400, 'Completion requires an evidence link or a repair photo.');
    const revision = previous.revision + 1;
    const event = { ...next, repairPhotos, revision, at: new Date().toISOString(), publisherRole };
    const progress = { ...next, revision, history: [...previous.history, event] };
    const status = { proposal: 'open', support: 'open', insufficient: 'rejected', discussion: 'open', voting: 'under_review', response: 'under_review', delivery: 'under_review', completed: 'implemented', rejected: 'rejected' }[next.stage];
    await proposal.update({ progress, status }, { transaction });
    if (progress.supportTarget) return advanceIfSupported(proposal, transaction);
    return { progress, status };
  });
}

async function advanceIfSupported(proposal, transaction) {
  const { progress, status } = proposal;
  if (progress?.stage !== 'support' || !progress.supportTarget) return {};
  const count = await SuggestionVote.count({ where: { targetType: 'suggestion', targetId: proposal.id, value: 1 }, transaction });
  if (count < progress.supportTarget) return { progress, status };
  const { history, ...snapshot } = progress;
  const next = { ...snapshot, revision: progress.revision + 1, stage: 'discussion',
    note: `🤝 ${count} / ${progress.supportTarget} → 💬` };
  const event = { ...next, at: new Date().toISOString(), publisherRole: 'automatic' };
  const updated = { ...next, history: [...history, event] };
  await proposal.update({ progress: updated }, { transaction });
  return { progress: updated, status };
}

module.exports = { updateProgress, advanceIfSupported };
