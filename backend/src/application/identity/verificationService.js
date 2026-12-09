const { ORG_ROLES } = require('../../domain/identity/roles');
const { assertCan } = require('../../domain/identity/permissions');
const { assertCanDecide } = require('../../domain/identity/verificationPolicy');
const { ConflictError, NotFoundError, ValidationError } = require('../../shared/errors');

function createVerificationService({ models, fileService = null, clock = () => new Date() }) {
  const { User } = models;

  async function submit(actor, { fileId = null, fileName = '', mimeType = null, sizeBytes = 0 } = {}) {
    assertCan(actor, 'verification.submit');
    const now = clock();

    // Check the state before linking the upload: previously a submission from a pending or
    // approved account linked (consumed) the uploaded file and only then answered 409.
    const prev = await User.findById(actor.id).select('role verification.status verification.document.fileId').lean();
    if (!prev || !ORG_ROLES.includes(prev.role) || !['not_submitted', 'rejected'].includes(prev.verification?.status)) {
      throw new ConflictError('CONFLICT', 'Verification cannot be submitted in its current state');
    }

    let linkedDoc = null;
    if (fileId && fileService) {
      const linked = await fileService.link(actor, fileId, {
        purpose: 'verification_document',
        linkedTo: `user:${actor.id}`,
      });
      linkedDoc = {
        fileId: linked.fileId,
        fileName: linked.filename || fileName,
        mimeType: linked.mimeType,
        sizeBytes: linked.sizeBytes,
        uploadedAt: now,
      };
    } else {
      if (!fileName) {
        throw new ValidationError('VALIDATION_FAILED', 'fileId is required');
      }
      linkedDoc = {
        fileId: null,
        fileName: String(fileName).slice(0, 200),
        mimeType: mimeType || 'image/png',
        sizeBytes: sizeBytes || 0,
        uploadedAt: now,
      };
    }

    const oldFileId = prev?.verification?.document?.fileId;

    const updated = await User.findOneAndUpdate(
      {
        _id: actor.id,
        role: { $in: [...ORG_ROLES] },
        'verification.status': { $in: ['not_submitted', 'rejected'] },
      },
      {
        $set: {
          'verification.status': 'pending',
          'verification.document': linkedDoc,
          'verification.reviewNote': '',
        },
        $push: {
          'verification.history': {
            $each: [{ status: 'pending', note: '', by: null, at: now }],
            $slice: -50,
          },
        },
      },
      { returnDocument: 'after' }
    )
      .select('name email role accountStatus verification organizationName phone createdAt')
      .lean();

    if (!updated) {
      throw new ConflictError('CONFLICT', 'Verification cannot be submitted in its current state');
    }

    if (oldFileId && fileService && String(oldFileId) !== String(linkedDoc.fileId)) {
      await fileService.remove(oldFileId).catch(() => {});
    }

    return {
      result: updated,
      events: [
        {
          type: 'user.verificationChanged',
          resource: 'user',
          id: String(actor.id),
          userId: String(actor.id),
          summary: { status: 'pending' },
        },
      ],
    };
  }

  async function list(actor, { status = 'pending', role = null } = {}) {
    assertCan(actor, 'verification.review');
    const filter = {
      role: role && ORG_ROLES.includes(role) ? role : { $in: [...ORG_ROLES] },
    };
    if (status) {
      filter['verification.status'] = status;
    }
    return User.find(filter)
      .sort({ createdAt: 1 })
      .select('name email role accountStatus verification organizationName phone createdAt')
      .lean();
  }

  async function get(actor, userId) {
    assertCan(actor, 'verification.review');
    const user = await User.findOne({ _id: userId, role: { $in: [...ORG_ROLES] } })
      .select('name email role accountStatus verification organizationName phone createdAt')
      .lean();
    if (!user) {
      throw new NotFoundError('USER_NOT_FOUND', 'Verification submission not found');
    }
    return user;
  }

  async function decide(actor, userId, { decision, note = '' }) {
    assertCan(actor, 'verification.review');
    const target = await User.findOne({ _id: userId, role: { $in: [...ORG_ROLES] } })
      .select('name email role accountStatus verification organizationName phone createdAt')
      .lean();
    assertCanDecide(actor, target, { decision, note });

    const now = clock();
    const updated = await User.findOneAndUpdate(
      {
        _id: userId,
        role: { $in: [...ORG_ROLES] },
        'verification.status': 'pending',
      },
      {
        $set: {
          'verification.status': decision,
          'verification.reviewedBy': actor.id,
          'verification.reviewedAt': now,
          'verification.reviewNote': String(note || '').trim(),
        },
        $push: {
          'verification.history': {
            $each: [{ status: decision, note: String(note || '').trim(), by: actor.id, at: now }],
            $slice: -50,
          },
        },
      },
      { returnDocument: 'after' }
    )
      .select('name email role accountStatus verification organizationName phone createdAt')
      .lean();

    if (!updated) {
      throw new ConflictError('NOT_PENDING', 'Verification submission is no longer pending');
    }

    return {
      result: updated,
      events: [
        {
          type: 'user.verificationChanged',
          resource: 'user',
          id: String(userId),
          userId: String(userId),
          summary: { status: decision },
        },
      ],
    };
  }

  return { submit, list, get, decide };
}

module.exports = { createVerificationService };
