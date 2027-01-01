const { logFailure } = require('../utils/logFailure');
const { sequelize, Location, MunicipalProject, ProjectUpdate, ProjectVote } = require('../models');
const { canManage } = require('../services/locationManagementPermissions');
const { getDescendantLocationIds } = require('../utils/locationUtils');
const options = require('../../lib/municipalProjectOptions.json');

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function id(value) {
  if (!/^[1-9]\d*$/.test(value) || Number(value) > 2147483647) fail(400, 'Invalid ID');
  return Number(value);
}

function validate(body) {
  const invalid = field => fail(400, 'Invalid project field: ' + field);
  function text(field, limit, required = false, input = body) {
    const value = input[field] ?? '';
    if (typeof value !== 'string' || value.length > limit || (required && !value.trim())) invalid(field);
    return value.trim();
  }
  function link(input) {
    const value = text('url', 2048, true, input);
    if (!/^https:\/\/[^/\\\s]/.test(value) || /[\s\\]/.test(value)) invalid('url');
    let url;
    try { url = new URL(value); } catch { invalid('url'); }
    if (url.protocol !== 'https:' || url.username || url.password) invalid('url');
    return value;
  }
  const data = {
    title: text('title', 200, true),
    description: text('description', 3000),
    authority: text('authority', 200, true),
    funding: text('funding', 300),
    note: text('note', 1500, true),
    milestone: text('milestone', 300),
    target: text('target', 10),
    date: text('date', 10, true),
    source: text('source', 200, true),
    url: link(body),
  };
  if (body.studies !== undefined) {
    if (!Array.isArray(body.studies) || body.studies.length > options.maxStudies) invalid('studies');
    data.studies = body.studies.map(item => {
      if (!options.studyTypes.includes(item?.type)) invalid('studies');
      return {
        type: item.type, title: text('title', 200, true, item), url: link(item),
        source: text('source', 200, false, item), description: text('description', 600, false, item),
      };
    });
  }
  if (typeof body.isPublished !== 'boolean') invalid('isPublished');
  for (const field of ['kind', 'category', 'status', 'evidence']) {
    if (!options[field].includes(body[field])) invalid(field);
    data[field] = body[field];
  }
  for (const field of options.amounts) {
    const amount = body[field];
    if (amount == null || amount === '') data[field] = null;
    else if (typeof amount === 'number' && /^\d{1,12}(\.\d{1,2})?$/.test(String(amount))) data[field] = amount;
    else invalid(field);
  }
  // Preserve year/month precision when the source gives no specific day.
  for (const field of ['date', 'target']) {
    const value = data[field];
    if (!value) continue;
    if (field === 'target' && !data.milestone) invalid('milestone');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) &&
        !(field === 'target' && /^\d{4}(-\d{2})?$/.test(value))) invalid(field);
    const day = value + (value.length === 4 ? '-01-01' : value.length === 7 ? '-01' : '');
    if (Number.isNaN(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day) invalid(field);
  }
  return data;
}

const handle = (fn, { allowParentList = false } = {}) => async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  try {
    const key = req.params.locationId;
    const where = /^\d+$/.test(key) ? { id: id(key) } : { slug: key };
    const location = await Location.findOne({
      where, attributes: ['id', 'slug', 'name', 'name_local', 'type'],
    });
    if (!location) fail(404, 'Location not found');
    // International, country and municipality locations can own projects.
    // Other parent pages are public aggregations only. International and
    // national project writes are restricted to global administrators.
    if (!['municipality', 'country', 'international'].includes(location.type)) {
      if (!allowParentList || req.params.id) fail(404, 'Project location not found');
      return await fn(req, res, location, false);
    }
    const allowed = location.type !== 'municipality'
      ? req.user?.role === 'admin'
      : await canManage(req.user, location.id);
    await fn(req, res, location, allowed);
  } catch (error) {
    if (!error.status) logFailure('Municipal projects:', error);
    res.status(error.status || 500).json({ success: false, message: error.status ? error.message : 'Project request failed' });
  }
};

async function opinions(projectId, user) {
  const results = {};
  for (const key of ['support', 'execution']) {
    results[key] = { positive: 0, neutral: 0, negative: 0, mine: null };
  }
  const counts = await ProjectVote.count({ where: { projectId }, group: ['question', 'answer'] });
  for (const { question, answer, count } of counts) results[question][answer] = Number(count);
  if (user) {
    const votes = await ProjectVote.findAll({ where: { projectId, userId: user.id } });
    for (const vote of votes) results[vote.question].mine = vote.answer;
  }
  return results;
}

exports.vote = handle(async (req, res, location) => {
  const { question, answer } = req.body || {};
  if (!['support', 'execution'].includes(question) || !['positive', 'neutral', 'negative', null].includes(answer)) {
    fail(400, 'Invalid project vote');
  }
  const projectId = id(req.params.id);
  const where = { projectId, userId: req.user.id, question };
  await sequelize.transaction(async transaction => {
    const project = await MunicipalProject.findOne({
      where: { id: projectId, locationId: location.id, isPublished: true }, transaction, lock: transaction.LOCK.SHARE,
    });
    if (!project) fail(404, 'Project not found');
    if (answer === null) await ProjectVote.destroy({ where, transaction });
    else await ProjectVote.upsert({ ...where, answer }, { transaction });
  });
  res.json({ success: true, opinions: await opinions(projectId, req.user) });
});

async function readProjects(req, res, location, allowed) {
  const where = { locationId: location.id };
  // Aggregations are always public, even for an admin. Private drafts are
  // visible only on the owning location's direct list or detail view.
  const aggregate = !req.params.id && location.type !== 'municipality'
    && req.query.includeDescendants !== 'false';
  if (!allowed || aggregate) where.isPublished = true;
  const result = { success: true, location, canManage: allowed && !aggregate };
  if (!req.params.id) {
    if (aggregate) {
      where.locationId = await getDescendantLocationIds(location.id, true);
    }
    const records = await MunicipalProject.findAll({ where, order: [['updatedAt', 'DESC'], ['id', 'DESC']] });
    const projects = records.map(record => record.toJSON());
    const published = projects.filter(project => project.isPublished);
    if (published.length) {
      const counts = await ProjectVote.count({
        where: { projectId: published.map(project => project.id), question: 'support' },
        group: ['projectId', 'answer'],
      });
      const scores = new Map();
      for (const { projectId, answer, count } of counts) {
        const weight = answer === 'positive' ? 1 : answer === 'negative' ? -1 : 0;
        scores.set(projectId, (scores.get(projectId) || 0) + weight * Number(count));
      }
      for (const project of published) project.supportScore = scores.get(project.id) || 0;
    }
    if (aggregate && projects.length) {
      const owners = await Location.findAll({
        where: { id: [...new Set(projects.map(project => project.locationId))] },
        attributes: ['id', 'slug', 'name', 'name_local'],
      });
      const byId = new Map(owners.map(owner => [owner.id, owner]));
      return res.json({ ...result, projects: projects.map(project => ({
        ...project, owner: byId.get(project.locationId),
      })) });
    }
    return res.json({ ...result, projects });
  }
  const project = await MunicipalProject.findOne({ where: { ...where, id: id(req.params.id) } });
  if (!project) fail(404, 'Project not found');
  const history = await ProjectUpdate.findAll({
    where: { projectId: project.id }, attributes: ['revision', 'snapshot', 'createdAt'], order: [['revision', 'DESC']],
  });
  if (project.isPublished) result.opinions = await opinions(project.id, req.user);
  res.json({ ...result, project, history });
}

exports.read = handle(readProjects, { allowParentList: true });

exports.save = handle(async (req, res, location, allowed) => {
  if (!allowed) fail(403, 'Project location access required');
  const current = validate(req.body || {});
  const { isPublished, revision } = req.body;
  const locationId = location.id;
  const project = await sequelize.transaction(async transaction => {
    let record;
    if (req.params.id) {
      const where = { id: id(req.params.id), locationId };
      record = await MunicipalProject.findOne({ where, transaction, lock: transaction.LOCK.UPDATE });
      if (!record) fail(404, 'Project not found');
      if (record.revision !== revision) fail(409, 'Project has changed. Reload before editing.');
      // Older editors omit this field. Only an explicit empty list clears it.
      if (!current.studies && record.current.studies) current.studies = record.current.studies;
      await record.update({ current, isPublished, revision: revision + 1 }, { transaction });
    } else {
      record = await MunicipalProject.create({ locationId, current, isPublished }, { transaction });
    }
    // Only public revisions enter the permanent timeline. Draft edits stay private.
    if (isPublished) {
      await ProjectUpdate.create({
        projectId: record.id, authorId: req.user.id, revision: record.revision, snapshot: current,
      }, { transaction });
    }
    return record;
  });
  res.status(req.params.id ? 200 : 201).json({
    success: true, project, opinions: isPublished ? await opinions(project.id, req.user) : null,
  });
});
