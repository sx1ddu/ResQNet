const path = require('node:path');
const { assertCan } = require('../../domain/identity/permissions');
const {
  ValidationError,
  NotFoundError,
  AppError,
} = require('../../shared/errors');

const ALLOWED_BY_PURPOSE = Object.freeze({
  verification_document: new Set(['image/png', 'image/jpeg', 'application/pdf']),
  incident_photo: new Set(['image/png', 'image/jpeg']),
});

function detectMimeFromMagic(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // PDF: 25 50 44 46 2D (%PDF-)
  if (buf.length >= 5 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46 && buf[4] === 0x2d) {
    return 'application/pdf';
  }
  return null;
}

function parsePngDimensions(buf) {
  if (buf.length < 24) return null;
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

function sanitiseFilename(name = 'upload') {
  const base = path.basename(String(name)).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  return base || 'upload';
}

function createFileService({ storage, models = {}, rateLimitService = null, config = {}, clock = () => new Date() }) {
  const maxBytes = config.STORAGE_MAX_BYTES || 300 * 1024 * 1024;

  async function upload(actor, { file, purpose }) {
    assertCan(actor, `upload.create:${purpose}`);
    if (!file || !file.buffer) {
      throw new ValidationError('VALIDATION_FAILED', 'No file provided');
    }
    if (rateLimitService) {
      rateLimitService.checkLimit(`upload:1h:${actor.id}`, 10, 60 * 60 * 1000);
    }

    const total = await storage.totalBytes();
    if (total + file.buffer.length > maxBytes) {
      throw new AppError('STORAGE_FULL', 'File storage capacity limit reached', { status: 503, expose: true });
    }

    const sniffed = detectMimeFromMagic(file.buffer);
    const allowed = ALLOWED_BY_PURPOSE[purpose];
    if (!sniffed || !allowed || !allowed.has(sniffed)) {
      throw new ValidationError('FILE_TYPE_NOT_ALLOWED', 'Unsupported or mismatched file type', { status: 422 });
    }

    if (sniffed === 'image/png') {
      const dims = parsePngDimensions(file.buffer);
      if (dims && (dims.width > 10000 || dims.height > 10000 || dims.width === 0 || dims.height === 0)) {
        throw new ValidationError('FILE_TYPE_NOT_ALLOWED', 'Image dimensions exceed allowed limits', { status: 422 });
      }
    }

    const now = clock();
    const safeName = sanitiseFilename(file.originalname);
    const saved = await storage.put(file.buffer, {
      filename: safeName,
      mimeType: sniffed,
      metadata: {
        owner: String(actor.id),
        purpose,
        linkedTo: null,
        uploadedAt: now,
      },
    });

    return {
      fileId: String(saved.fileId),
      purpose,
      mimeType: sniffed,
      sizeBytes: saved.sizeBytes,
      filename: safeName,
      linkBy: new Date(now.getTime() + 24 * 3600000),
    };
  }

  async function link(actor, fileId, { purpose, linkedTo }) {
    const info = await storage.stat(fileId);
    if (!info) {
      throw new ValidationError('INVALID_ATTACHMENT', 'Referenced file does not exist', { status: 422 });
    }
    if (String(info.metadata?.owner) !== String(actor.id) || info.metadata?.purpose !== purpose || info.metadata?.linkedTo != null) {
      throw new ValidationError('INVALID_ATTACHMENT', 'Referenced file cannot be linked', { status: 422 });
    }
    // Conditional write: two concurrent reports referencing the same upload cannot both link it.
    const linked = storage.updateMetadataIf
      ? await storage.updateMetadataIf(fileId, { owner: String(actor.id), purpose, linkedTo: null }, { linkedTo })
      : (await storage.updateMetadata(fileId, { linkedTo }), true);
    if (!linked) {
      throw new ValidationError('INVALID_ATTACHMENT', 'Referenced file cannot be linked', { status: 422 });
    }
    return info;
  }

  async function linkBatch(actor, fileIds = [], { purpose, linkedTo }) {
    const out = [];
    for (const fid of fileIds) {
      const info = await link(actor, fid, { purpose, linkedTo });
      out.push({
        fileId: info.fileId,
        kind: 'photo',
        mimeType: info.mimeType,
        sizeBytes: info.sizeBytes,
        uploadedAt: info.uploadDate || new Date(),
      });
    }
    return out;
  }

  async function relinkBatch(fileIds = [], linkedTo) {
    for (const fid of fileIds) {
      await storage.updateMetadata(fid, { linkedTo });
    }
  }

  async function authorizeAndOpenStream(actor, fileId) {
    const info = await storage.stat(fileId);
    if (!info) throw new NotFoundError('FILE_NOT_FOUND', 'File not found');

    let assignedToActor = false;
    if (info.metadata?.purpose === 'incident_photo' && typeof info.metadata?.linkedTo === 'string' && info.metadata.linkedTo.startsWith('incident:') && models.Incident) {
      const incId = info.metadata.linkedTo.slice('incident:'.length);
      const inc = await models.Incident.findById(incId).select('assignedTeam').lean();
      if (inc?.assignedTeam && String(inc.assignedTeam) === String(actor.id)) {
        assignedToActor = true;
      }
    }

    assertCan(actor, 'file.read', info.metadata, { assignedToActor });

    return {
      info,
      stream: storage.openReadStream(fileId),
    };
  }

  async function remove(fileId) {
    return storage.delete(fileId);
  }

  async function cleanupOrphans() {
    const cutoff = new Date(clock().getTime() - 24 * 3600000);
    const orphans = await storage.findOrphans(cutoff);
    for (const o of orphans) {
      await storage.delete(o._id);
    }
    return orphans.length;
  }

  return {
    upload,
    link,
    linkBatch,
    relinkBatch,
    authorizeAndOpenStream,
    remove,
    cleanupOrphans,
    detectMimeFromMagic,
    sanitiseFilename,
  };
}

module.exports = { createFileService, detectMimeFromMagic, sanitiseFilename };
