'use strict';
const { logFailure } = require('../utils/logFailure');

const { randomBytes, createHash } = require('node:crypto');
const embedSession = code => 'embed:' + createHash('sha256').update(code).digest('hex');
const { guestPollKey } = require('../utils/guestPollKey');
const { PollVote } = require('../models');
const pollService = require('../services/pollService');
const badgeService = require('../services/badgeService');
const { ensureGuestVoterId, getGuestVoterId } = require('../utils/guestVoter');

// ---------------------------------------------------------------------------
// Request helpers (stay in the controller — they read from req)
// ---------------------------------------------------------------------------

/**
 * Build a minimal plain user object from req.user.
 * Returns null when the request is unauthenticated.
 */
const toUserObj = (reqUser) =>
  reqUser ? { id: reqUser.id, role: reqUser.role } : null;

// ---------------------------------------------------------------------------
// Controller — thin HTTP layer
// ---------------------------------------------------------------------------

const pollController = {
  // Create a new poll
  createPoll: async (req, res) => {
    const result = await pollService.createPoll(req.user.id, req.body);
    if (!result.success) {
      return res.status(result.status).json({
        success: false,
        message: result.message,
        ...(result.error !== undefined && { error: result.error })
      });
    }
    const responsePoll = pollService.sanitizePoll(result.data, toUserObj(req.user));
    badgeService.evaluate(req.user.id).catch(err => logFailure('Badge evaluation error:', err));
    return res.status(201).json({
      success: true,
      message: 'Poll created successfully.',
      data: responsePoll
    });
  },

  // Get all polls with filtering and pagination
  getAllPolls: async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const result = await pollService.getAllPolls(req.query, toUserObj(req.user), getGuestVoterId(req));
    if (!result.success) {
      return res.status(result.status).json({
        success: false,
        message: result.message,
        ...(result.error !== undefined && { error: result.error })
      });
    }
    return res.status(200).json({
      success: true,
      data: result.data.polls,
      pagination: result.data.pagination
    });
  },

  // Get a specific poll by ID
  getPollById: async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const result = await pollService.getPollById(req.params.id, toUserObj(req.user), getGuestVoterId(req));
    if (!result.success) {
      return res.status(result.status).json({
        success: false,
        message: result.message,
        ...(result.error !== undefined && { error: result.error })
      });
    }
    return res.status(200).json({
      success: true,
      data: result.data
    });
  },

  // Update a poll
  updatePoll: async (req, res) => {
    const result = await pollService.updatePoll(
      req.params.id,
      req.user.id,
      req.user.role,
      req.body
    );
    if (!result.success) {
      return res.status(result.status).json({
        success: false,
        message: result.message,
        ...(result.error !== undefined && { error: result.error })
      });
    }
    const responsePoll = pollService.sanitizePoll(result.data, toUserObj(req.user));
    return res.status(200).json({
      success: true,
      message: 'Poll updated successfully.',
      data: responsePoll
    });
  },

  // Delete a poll
  deletePoll: async (req, res) => {
    const result = await pollService.deletePoll(req.params.id, req.user.id, req.user.role);
    if (!result.success) {
      return res.status(result.status).json({
        success: false,
        message: result.message,
        ...(result.error !== undefined && { error: result.error })
      });
    }
    return res.status(200).json({
      success: true,
      message: 'Poll and all related data deleted successfully.'
    });
  },

  withdrawVote: async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const pollId = Number(req.params.id);
    if (!Number.isSafeInteger(pollId) || pollId < 1) return res.sendStatus(400);
    const receipt = req.body?.withdrawalCode;
    const sessionId = typeof receipt === 'string' && /^[a-f0-9]{48}$/.test(receipt)
      ? embedSession(receipt) : getGuestVoterId(req);
    if (!req.user && !sessionId) return res.sendStatus(404);
    const owner = req.user ? { userId: req.user.id } : { userId: null, isAuthenticated: false, sessionId };
    const removed = await PollVote.destroy({ where: { pollId, ...owner } });
    if (!removed) return res.sendStatus(404);
    return res.json({ success: true });
  },

  // Vote on a poll
  votePoll: async (req, res) => {
    if (req.body?.voteConsent !== 'poll-v1') {
      return res.status(400).json({ success: false, message: 'Χρειάζεται ρητή συγκατάθεση για τη συγκεκριμένη ψήφο.' });
    }
    const userId = req.user ? req.user.id : null;
    const userRole = req.user ? req.user.role : null;
    // Third-party embeds cannot rely on cookies. Issue a revocable per-ballot receipt.
    res.set('Cache-Control', 'private, no-store');
    const withdrawalCode = !userId && req.body.embedded === true ? randomBytes(24).toString('hex') : null;
    const result = await pollService.votePoll(
      req.params.id,
      req.body.optionId,
      userId,
      userRole,
      req.body.identityVisibility,
      userId ? null : withdrawalCode ? embedSession(withdrawalCode) : ensureGuestVoterId(req, res),
      userId ? null : guestPollKey(req.params.id, req.ip)
    );
    if (!result.success) {
      return res.status(result.status).json({
        success: false,
        message: result.message,
        ...(result.error !== undefined && { error: result.error })
      });
    }
    if (userId) {
      badgeService.evaluate(userId).catch(err => logFailure('Badge evaluation error:', err));
    }
    return res.status(200).json({
      success: true,
      message: 'Vote recorded successfully.',
      data: withdrawalCode ? { ...result.data, withdrawalCode } : result.data
    });
  },

  // Add a user-contributed option to a poll
  addPollOption: async (req, res) => {
    const { text, photoUrl, linkUrl, displayText, answerType, mediaAssetId } = req.body;
    const result = await pollService.addPollOption(req.params.id, req.user.id, {
      text,
      photoUrl,
      linkUrl,
      displayText,
      answerType,
      mediaAssetId,
    });
    if (!result.success) {
      return res.status(result.status).json({
        success: false,
        message: result.message,
        ...(result.error !== undefined && { error: result.error })
      });
    }
    return res.status(201).json({
      success: true,
      message: 'Option added successfully.',
      data: result.data
    });
  },

  // Get poll results
  getResults: async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const result = await pollService.getResults(
      req.params.id,
      toUserObj(req.user),
      getGuestVoterId(req)
    );
    if (!result.success) {
      return res.status(result.status).json({
        success: false,
        message: result.message,
        ...(result.error !== undefined && { error: result.error })
      });
    }
    return res.status(200).json({
      success: true,
      data: result.data
    });
  },

  // Get polls that the authenticated user has voted in
  getMyVotedPolls: async (req, res) => {
    const { page = 1, limit = 10 } = req.query;
    const result = await pollService.getMyVotedPolls(req.user.id, page, limit);
    if (!result.success) {
      return res.status(result.status).json({
        success: false,
        message: result.message,
        ...(result.error !== undefined && { error: result.error })
      });
    }
    return res.status(200).json({
      success: true,
      data: result.data.votes,
      pagination: result.data.pagination
    });
  },

  // Export auditable poll data (creator / admin only)
  exportPoll: async (req, res) => {
    const result = await pollService.exportPoll(req.params.id, req.user.id, req.user.role);
    if (!result.success) {
      return res.status(result.status).json({
        success: false,
        message: result.message,
        ...(result.error !== undefined && { error: result.error })
      });
    }
    return res.status(200).json({
      success: true,
      data: result.data
    });
  },

  // Get poll counts grouped by category
  getCategoryCounts: async (req, res) => {
    const result = await pollService.getCategoryCounts(req.query);
    if (!result.success) {
      return res.status(result.status).json({ success: false, message: result.message });
    }
    return res.status(200).json(result);
  }
};

module.exports = pollController;
