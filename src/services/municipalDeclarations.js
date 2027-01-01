'use strict';

const { Op } = require('sequelize');
const { MunicipalDeclaration: Claim, User, UserLocationRole, Location, sequelize } = require('../models');
const { getManageableLocationIdsFromAssignments } = require('../utils/locationUtils');
const { ServiceError } = require('./userService');

const place = { association: 'municipality', attributes: ['id', 'name', 'name_local', 'slug'] };
const live = { [Op.ne]: null };
const conflict = () => new ServiceError(409, 'Η δήλωση έχει αλλάξει. Ανανέωσε τη λίστα.');
const forbidden = () => new ServiceError(403, 'Δεν έχεις δικαίωμα ελέγχου αυτής της δήλωσης.');

async function mine(userId, transaction) {
  return Claim.findAll({
    where: { userId, slot: live }, include: [place], transaction,
    attributes: ['id', 'kind', 'slot', 'status', 'candidateOptIn', 'declaredAt', 'requestedAt', 'reviewedAt', 'method', 'revokedAt'],
    order: [['id', 'ASC']],
  });
}

async function lockApplicant(userId, transaction) {
  const account = await User.findByPk(userId, {
    attributes: ['id', 'disabledAt'], transaction, lock: transaction.LOCK.UPDATE,
  });
  if (!account || account.disabledAt) throw conflict();
}

function archive(row, transaction) {
  return row.update({ slot: null, archivedAt: new Date() }, { transaction });
}

async function submit(userId, body) {
  const { action, kind, locationId, id } = body;
  if (!['resident', 'voter'].includes(kind)) throw new ServiceError(400, 'Μη έγκυρη ιδιότητα.');
  return sequelize.transaction(async transaction => {
    await lockApplicant(userId, transaction);
    const rows = await Claim.findAll({ where: { userId, kind, slot: live }, transaction });
    const current = rows.find(row => row.slot === 'current');
    const change = rows.find(row => row.slot === 'change');
    const now = new Date();
    if (action === 'candidacy') {
      if (kind !== 'voter' || current?.status !== 'confirmed' || current.id !== id || typeof body.enabled !== 'boolean') throw conflict();
      await current.update({ candidateOptIn: body.enabled }, { transaction });
    } else if (action === 'declare') {
      if (body.accepted !== true || !Number.isSafeInteger(locationId)) {
        throw new ServiceError(400, 'Επίλεξε δήμο και επιβεβαίωσε τη δήλωσή σου.');
      }
      const municipality = await Location.findOne({ where: { id: locationId, type: 'municipality' }, transaction });
      if (!municipality) throw new ServiceError(400, 'Επίλεξε έγκυρο δήμο.');
      if ((current?.id ?? null) !== id || current?.locationId === locationId || change) throw conflict();
      // The first voter declaration locks the municipality even before review.
      const transfer = kind === 'voter' && Boolean(current);
      if (transfer && current.status === 'pending') throw conflict();
      if (current && !transfer) await archive(current, transaction);
      await Claim.create({
        userId, kind, locationId, declaredAt: now, slot: transfer ? 'change' : 'current',
        status: transfer ? 'pending' : 'declared', requestedAt: transfer ? now : null,
      }, { transaction });
    } else {
      const row = rows.find(item => item.id === id);
      if (!row || (change && row.slot === 'current')) throw conflict();
      if (action === 'cancel' && row.slot === 'change') {
        await archive(row, transaction);
      } else if (action === 'request' && ['declared', 'rejected', 'revoked'].includes(row.status)) {
        // A fresh ID prevents a stale review tab from approving a later request.
        const { slot, declaredAt, locationId: town } = row;
        await archive(row, transaction);
        await Claim.create({
          userId, kind, slot, declaredAt, locationId: town, status: 'pending', requestedAt: now,
        }, { transaction });
      } else if (action === 'cancel' && row.status === 'pending') {
        await archive(row, transaction);
        await Claim.create({
          userId, kind, slot: 'current', locationId: row.locationId, declaredAt: row.declaredAt, status: 'declared',
        }, { transaction });
      } else {
        throw conflict();
      }
    }
    return mine(userId, transaction);
  });
}

async function scope(actorId, transaction) {
  const actor = await User.findByPk(actorId, {
    attributes: ['role', 'disabledAt'], transaction, lock: transaction?.LOCK.SHARE,
  });
  if (!actor || actor.disabledAt) throw forbidden();
  if (actor.role === 'admin') return null;
  if (actor.role !== 'moderator') throw forbidden();
  const assignments = await UserLocationRole.findAll({
    where: { userId: actorId, roleKey: 'moderator' }, attributes: ['locationId'],
    transaction, lock: transaction?.LOCK.SHARE,
  });
  return getManageableLocationIdsFromAssignments(assignments, transaction);
}

async function queue(actorId, { view = 'pending', offset = 0 }) {
  const ids = await scope(actorId);
  if (!['pending', 'history'].includes(view) || !Number.isSafeInteger(Number(offset)) || Number(offset) < 0) {
    throw new ServiceError(400, 'Μη έγκυρο φίλτρο.');
  }
  const pending = view === 'pending';
  const where = pending ? { status: 'pending', slot: live } : { reviewedAt: { [Op.ne]: null } };
  where.userId = { [Op.ne]: actorId };
  if (ids !== null) where.locationId = { [Op.in]: ids };
  return Claim.findAndCountAll({
    where, include: [place, { association: 'applicant', attributes: ['id', 'username', 'firstNameNative', 'lastNameNative'] }],
    order: pending ? [['requestedAt', 'ASC'], ['id', 'ASC']] : [['reviewedAt', 'DESC'], ['id', 'DESC']],
    limit: 25, offset: Number(offset),
  });
}

async function review(actorId, id, { action, method }) {
  if (!Number.isSafeInteger(id) || id < 1) throw forbidden();
  return sequelize.transaction(async transaction => {
    const ids = await scope(actorId, transaction);
    const row = await Claim.findByPk(id, { transaction });
    if (!row || row.userId === actorId) throw forbidden();
    if (ids !== null && !ids.includes(row.locationId)) throw forbidden();
    await lockApplicant(row.userId, transaction);
    await row.reload({ transaction, lock: transaction.LOCK.UPDATE });
    if (!row.slot) throw conflict();
    if (action === 'revoke') {
      if (ids !== null) throw forbidden();
      if (row.status !== 'confirmed') throw conflict();
      await row.update({ status: 'revoked', candidateOptIn: false, revokedBy: actorId, revokedAt: new Date() }, { transaction });
      return;
    }
    if (row.status !== 'pending') throw conflict();
    const approve = action === 'approve';
    if (!approve && action !== 'reject') throw new ServiceError(400, 'Μη έγκυρη απόφαση.');
    if (approve && method !== 'evidence' && !(row.kind === 'resident' && method === 'personal')) {
      throw new ServiceError(400, 'Απαιτείται κατάλληλη μέθοδος επιβεβαίωσης.');
    }
    if (approve && row.slot === 'change') {
      const previous = await Claim.findOne({ where: { userId: row.userId, kind: row.kind, slot: 'current' }, transaction });
      if (!previous) throw conflict();
      await archive(previous, transaction);
    }
    await row.update({
      slot: approve ? 'current' : row.slot, status: approve ? 'confirmed' : 'rejected',
      method: approve ? method : null, reviewedAt: new Date(), reviewerId: actorId,
    }, { transaction });
  });
}

module.exports = { mine, submit, queue, review };
