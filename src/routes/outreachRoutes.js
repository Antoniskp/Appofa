const router = require('express').Router();
const { Op, Validator } = require('sequelize');
const { Organization, Location, User, OutreachRecord } = require('../models');
const csrf = require('../middleware/csrfProtection');

router.use((req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});

router.get('/', async (req, res) => {
  const where = req.query.templates === '1' ? { kind: 'template' } : {};
  const data = await OutreachRecord.findAll({ where, order: [['updatedAt', 'DESC'], ['id', 'DESC']] });
  res.json({ success: true, data });
});

router.get('/directory', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
  if (q.length < 2) return res.json({ success: true, data: [] });
  const match = { [OutreachRecord.sequelize.getDialect() === 'postgres' ? Op.iLike : Op.like]: '%' + q + '%' };
  const names = ['firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn'];
  const [orgs, towns, people] = await Promise.all([
    Organization.findAll({ attributes: ['name', 'contactEmail', 'type'], where: { name: match, isPublic: true }, limit: 12 }),
    Location.findAll({ attributes: ['name', 'name_local'], where: {
      type: 'municipality', [Op.or]: [{ name: match }, { name_local: match }],
    }, limit: 8 }),
    User.findAll({ attributes: [...names, 'contactEmail'], where: {
      claimStatus: { [Op.ne]: null }, [Op.or]: names.map(field => ({ [field]: match })),
    }, limit: 8 }),
  ]);
  res.json({ success: true, data: [
    ...orgs.map(o => ({ name: o.name, email: o.contactEmail, category: ['party', 'university'].includes(o.type) ? o.type : 'association' })),
    ...towns.map(t => ({ name: t.name_local || t.name, category: 'municipality' })),
    ...people.map(p => ({ name: p.fullNameNative || p.fullNameEn, email: p.contactEmail, category: 'person' })),
  ] });
});

const invalid = res => res.status(400).json({ success: false, message: 'Ελέγξτε τα πεδία και τη διεύθυνση email.' });
const conflict = res => res.status(409).json({ success: false, message: 'Η εγγραφή άλλαξε. Ανανεώστε τη σελίδα.' });
const line = (s, max = 255) => typeof s === 'string' && s.trim() && s.length <= max && !/[\r\n\0]/.test(s);
const validDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
  && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;

async function save(req, res) {
  if (req.params.id && !/^[1-9]\d{0,8}$/.test(req.params.id)) return invalid(res);
  const input = req.body || {};
  const { kind, name, category, email, language, subject, body, status, followUp, contactId } = input;
  const row = req.params.id ? await OutreachRecord.findByPk(req.params.id) : OutreachRecord.build();
  if (!row || (!row.isNewRecord && (input.version !== row.version || kind !== row.kind))) return conflict(res);
  if (!['contact', 'template', 'draft'].includes(kind) || !line(name) || !line(category, 40)) return invalid(res);
  if (kind !== 'template' && email !== '' && (!line(email) || !Validator.isEmail(email))) return invalid(res);
  if (kind !== 'contact' && (!['el', 'en'].includes(language) || !line(subject, 200)
    || typeof body !== 'string' || !body.trim() || body.length > 10000)) return invalid(res);

  if (!row.sentAt) {
    row.set({ name: name.trim(), category });
    if (kind !== 'template') row.email = email;
    if (kind !== 'contact') row.set({ language, subject, body });
    if (kind === 'draft') {
      if (contactId != null && (!Number.isSafeInteger(contactId)
        || !await OutreachRecord.count({ where: { id: contactId, kind: 'contact' } }))) return invalid(res);
      row.contactId = contactId ?? null;
    }
  }
  if (kind === 'draft') {
    if (followUp && !validDate(followUp)) return invalid(res);
    const allowed = row.sentAt ? ['sent', 'replied'] : ['draft', 'ready'];
    if (row.status === 'ready' && !row.changed()) allowed.push('sent');
    if (!allowed.includes(status) || (status !== 'draft' && !row.email)) return invalid(res);
    if (status === 'sent' && !row.sentAt) row.sentAt = new Date();
    row.set({ status, followUp: followUp || null });
  }
  row.kind = kind;
  try {
    await row.save();
    res.json({ success: true, data: row });
  } catch (error) {
    if (error.name === 'SequelizeOptimisticLockError') return conflict(res);
    throw error;
  }
}

router.post('/', csrf, save);
router.put('/:id', csrf, save);
router.delete('/:id', csrf, async (req, res) => {
  const version = req.body?.version;
  if (!Number.isInteger(version) || !/^[1-9]\d{0,8}$/.test(req.params.id)) return invalid(res);
  const count = await OutreachRecord.destroy({ where: { id: req.params.id, version } });
  if (!count) return conflict(res);
  res.json({ success: true });
});

module.exports = router;
