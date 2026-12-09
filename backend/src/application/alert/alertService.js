const { assertCan } = require('../../domain/identity/permissions');
const { NotFoundError } = require('../../shared/errors');

function createAlertService({ models, clock = () => new Date() }) {
  const { Alert } = models;

  async function listActive() {
    const now = clock();
    return Alert.find({
      active: true,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
    })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean();
  }

  async function create(actor, { message, severity = 'warning', expiresInHours = 24 }, idempotencyKey = undefined) {
    assertCan(actor, 'alert.create');
    const now = clock();

    if (idempotencyKey) {
      const existing = await Alert.findOne({ issuedBy: actor.id, idempotencyKey }).lean();
      if (existing) return { result: existing, events: [], replayed: true };
    }

    const expiresAt = expiresInHours ? new Date(now.getTime() + expiresInHours * 3600000) : null;
    try {
      const alert = await Alert.create({
        message: String(message).trim(),
        severity,
        issuedBy: actor.id,
        active: true,
        expiresAt,
        idempotencyKey: idempotencyKey || undefined,
      });
      const obj = alert.toObject();
      return {
        result: obj,
        events: [{ type: 'alert.created', resource: 'alert', id: String(obj._id), alert: obj }],
        replayed: false,
      };
    } catch (err) {
      if (err?.code === 11000 && idempotencyKey) {
        const existing = await Alert.findOne({ issuedBy: actor.id, idempotencyKey }).lean();
        if (existing) return { result: existing, events: [], replayed: true };
      }
      throw err;
    }
  }

  async function dismiss(actor, id) {
    assertCan(actor, 'alert.dismiss');
    const now = clock();
    const updated = await Alert.findByIdAndUpdate(
      id,
      { $set: { active: false, dismissedBy: actor.id, dismissedAt: now } },
      { returnDocument: 'after' }
    ).lean();
    if (!updated) throw new NotFoundError('ALERT_NOT_FOUND', 'Alert not found');
    return {
      result: updated,
      events: [{ type: 'alert.dismissed', resource: 'alert', id: String(updated._id), alert: updated }],
    };
  }

  return { listActive, create, dismiss };
}

module.exports = { createAlertService };
