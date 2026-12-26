'use strict';

const { UniqueConstraintError } = require('sequelize');
const { MunicipalProject, Comment, Report, User, LegalLibraryTarget } = require('../models');

const CONTENT_TYPES = ['article', 'person', 'poll', 'comment', 'candidate', 'user', 'project'];
const CATEGORIES = ['misinformation', 'harassment', 'spam', 'privacy_violation', 'impersonation', 'inappropriate_content', 'other'];
const REVIEW_CONTENT_TYPES = [...CONTENT_TYPES, 'law'];
const REPORT_STATUSES = ['pending', 'reviewed', 'dismissed', 'actioned'];

function parseListPagination(query = {}) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  return { page, limit, offset: (page - 1) * limit };
}

async function attachTargets(rows) {
  const reports = await attachLawTargets(rows);
  const commentIds = reports.filter(row => row.contentType === 'comment').map(row => row.contentId);
  const comments = commentIds.length ? await Comment.findAll({
    where: { id: commentIds, entityType: 'project' }, attributes: ['id', 'entityId'], raw: true,
  }) : [];
  const parents = new Map(comments.map(row => [row.id, row.entityId]));
  const projectId = row => row.contentType === 'project' ? row.contentId : row.contentType === 'comment' && parents.get(row.contentId);
  const ids = reports.map(projectId).filter(Boolean);
  if (!ids.length) return reports;
  const projects = await MunicipalProject.findAll({ where: { id: ids }, attributes: ['id', 'locationId'], raw: true });
  const locations = new Map(projects.map(row => [row.id, row.locationId]));
  return reports.map(row => {
    const id = projectId(row);
    if (!locations.has(id)) return row;
    const hash = row.contentType === 'comment' ? '#comment-' + row.contentId : '';
    return { ...row.toJSON(), projectUrl: '/locations/' + locations.get(id) + '/projects/' + id + hash };
  });
}

async function attachLawTargets(reports) {
  const ids = [...new Set(reports.filter(report => report.contentType === 'law').map(report => report.contentId))];
  if (!ids.length) return reports;
  const targets = await LegalLibraryTarget.findAll({ where: { id: ids }, attributes: ['id', 'documentId', 'unitId', 'label'], raw: true });
  const byId = new Map(targets.map(target => [target.id, target]));
  return reports.map(report => report.contentType === 'law'
    ? { ...report.toJSON(), lawTarget: byId.get(report.contentId) || null }
    : report);
}

const reportController = {
  // POST /api/reports — public (optionalAuth)
  submitReport: async (req, res) => {
    const { contentType, contentId, category, message, reporterName, reporterEmail } = req.body;

    // Validate contentType
    if (!contentType || !CONTENT_TYPES.includes(contentType)) {
      return res.status(400).json({ success: false, message: 'Invalid or missing contentType.' });
    }

    // Validate contentId
    const parsedContentId = parseInt(contentId);
    if (!contentId || !Number.isInteger(parsedContentId) || parsedContentId < 1) {
      return res.status(400).json({ success: false, message: 'Invalid or missing contentId.' });
    }

    if (contentType === 'project' && !await MunicipalProject.findOne({ where: { id: parsedContentId, isPublished: true } })) {
      return res.status(404).json({ success: false, message: 'Project not found.' });
    }

    // Validate category
    const isVotingReport = contentType === 'poll' && category === 'vote_manipulation';
    if (!CATEGORIES.includes(category) && !isVotingReport) {
      return res.status(400).json({ success: false, message: 'Invalid or missing category.' });
    }

    const isAuthenticated = !!req.user;

    // If not authenticated, require name and email
    if (!isAuthenticated) {
      if (!reporterName || !reporterEmail) {
        return res.status(400).json({ success: false, message: 'Name and email are required for unauthenticated reports.' });
      }
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(reporterEmail)) {
        return res.status(400).json({ success: false, message: 'Invalid email address.' });
      }
    }

    // Check for duplicate pending report
    const duplicateWhere = { contentType, contentId: parsedContentId, status: 'pending' };
    if (isAuthenticated) {
      duplicateWhere.reportedByUserId = req.user.id;
    } else {
      duplicateWhere.reporterEmail = reporterEmail;
    }

    const existing = await Report.findOne({ where: duplicateWhere });
    if (existing) {
      return res.status(409).json({ success: false, message: 'You have already submitted a pending report for this content.' });
    }

    const report = await Report.create({
      contentType,
      contentId: parsedContentId,
      category,
      message: message || null,
      reporterName: isAuthenticated ? null : reporterName,
      reporterEmail: isAuthenticated ? null : reporterEmail,
      reportedByUserId: isAuthenticated ? req.user.id : null,
      status: 'pending'
    });

    return res.status(201).json({
      success: true,
      data: { report: { id: report.id, contentType: report.contentType, contentId: report.contentId, status: report.status } },
      message: 'Report submitted.'
    });
  },

  // GET /api/reports — admin/moderator
  getReports: async (req, res) => {
    const { status, contentType } = req.query;
    const { page, limit, offset } = parseListPagination(req.query);

    const where = {};
    if (status) {
      if (!REPORT_STATUSES.includes(status)) {
        return res.status(400).json({ success: false, message: 'Invalid report status.' });
      }
      where.status = status;
    }
    if (contentType) {
      if (!REVIEW_CONTENT_TYPES.includes(contentType)) {
        return res.status(400).json({ success: false, message: 'Invalid contentType.' });
      }
      where.contentType = contentType;
    }

    const { count, rows } = await Report.findAndCountAll({
      where,
      include: [
        { model: User, as: 'reporter', attributes: ['id', 'username'], required: false },
        { model: User, as: 'reviewer', attributes: ['id', 'username'], required: false }
      ],
      limit,
      offset,
      order: [['createdAt', req.query.order === 'asc' ? 'ASC' : 'DESC'], ['id', 'ASC']]
    });

    return res.status(200).json({
      success: true,
      data: {
        reports: await attachTargets(rows),
        pagination: {
          total: count,
          page,
          totalPages: Math.ceil(count / limit),
          itemsPerPage: limit
        }
      }
    });
  },

  // GET /api/reports/:id — admin/moderator
  getReportById: async (req, res) => {
    const report = await Report.findByPk(req.params.id, {
      include: [
        { model: User, as: 'reporter', attributes: ['id', 'username'], required: false },
        { model: User, as: 'reviewer', attributes: ['id', 'username'], required: false }
      ]
    });

    if (!report) {
      return res.status(404).json({ success: false, message: 'Report not found.' });
    }

    const [withTarget] = await attachTargets([report]);
    return res.status(200).json({ success: true, data: { report: withTarget } });
  },

  // POST /api/reports/:id/review — admin/moderator
  reviewReport: async (req, res) => {
    const { action, adminNotes } = req.body;

    const VALID_ACTIONS = ['dismiss', 'action', 'mark_reviewed', 'reopen', 'update_notes'];
    if (!action || !VALID_ACTIONS.includes(action)) {
      return res.status(400).json({ success: false, message: 'Invalid action.' });
    }

    const report = await Report.findByPk(req.params.id);
    if (!report) {
      return res.status(404).json({ success: false, message: 'Report not found.' });
    }

    if (action === 'reopen') {
      try {
        await report.update({
          status: 'pending',
          adminNotes: null,
          reviewedBy: null,
          reviewedAt: null
        });
      } catch (error) {
        if (!(error instanceof UniqueConstraintError) || report.contentType !== 'law') throw error;
        return res.status(409).json({ success: false, message: 'The reporter already has a pending report for this provision.' });
      }
    } else if (action === 'update_notes') {
      await report.update({ adminNotes: adminNotes || null });
    } else {
      const statusMap = {
        dismiss: 'dismissed',
        action: 'actioned',
        mark_reviewed: 'reviewed'
      };
      await report.update({
        status: statusMap[action],
        adminNotes: adminNotes || null,
        reviewedBy: req.user.id,
        reviewedAt: new Date()
      });
    }

    const [withTarget] = await attachTargets([report]);
    return res.status(200).json({ success: true, data: { report: withTarget } });
  },

  // GET /api/reports/content/:contentType/:contentId — admin/moderator
  getReportsByContent: async (req, res) => {
    const { contentType, contentId } = req.params;

    if (!REVIEW_CONTENT_TYPES.includes(contentType)) {
      return res.status(400).json({ success: false, message: 'Invalid contentType.' });
    }

    const parsedContentId = parseInt(contentId);
    if (!Number.isInteger(parsedContentId) || parsedContentId < 1) {
      return res.status(400).json({ success: false, message: 'Invalid contentId.' });
    }

    const reports = await Report.findAll({
      where: { contentType, contentId: parsedContentId },
      include: [
        { model: User, as: 'reporter', attributes: ['id', 'username'], required: false },
        { model: User, as: 'reviewer', attributes: ['id', 'username'], required: false }
      ],
      order: [['createdAt', 'DESC']]
    });

    return res.status(200).json({ success: true, data: { reports: await attachTargets(reports) } });
  }
};

module.exports = reportController;
