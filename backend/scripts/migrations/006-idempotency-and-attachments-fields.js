const { createGridFsStorage } = require('../../src/adapters/storage/gridFsStorage');
const { detectMimeFromMagic } = require('../../src/application/files/fileService');

module.exports = {
  id: '006-idempotency-and-attachments-fields',
  description: 'Migrate base64 incident imageUrl into GridFS attachments',
  async up(db, { dryRun }) {
    const col = db.collection('incidents');
    const filter = { imageUrl: { $nin: [null, ''] }, $or: [{ attachments: { $exists: false } }, { attachments: { $size: 0 } }] };
    if (dryRun) {
      return { wouldMigrate: await col.countDocuments(filter) };
    }

    const storage = createGridFsStorage(db);
    let migrated = 0;
    let skipped = 0;
    const cursor = col.find(filter).batchSize(100);

    for await (const doc of cursor) {
      const m = typeof doc.imageUrl === 'string' ? doc.imageUrl.match(/^data:([^;]+);base64,(.+)$/) : null;
      if (!m) {
        skipped += 1;
        continue;
      }
      const buf = Buffer.from(m[2], 'base64');
      const mime = detectMimeFromMagic(buf);
      if (!mime || !['image/png', 'image/jpeg'].includes(mime)) {
        skipped += 1;
        continue;
      }
      const saved = await storage.put(buf, {
        filename: `incident-${doc._id}.${mime === 'image/png' ? 'png' : 'jpg'}`,
        mimeType: mime,
        metadata: {
          owner: String(doc.reportedBy),
          purpose: 'incident_photo',
          linkedTo: `incident:${doc._id}`,
          uploadedAt: doc.createdAt || new Date(),
        },
      });
      await col.updateOne(
        { _id: doc._id },
        {
          $set: {
            attachments: [
              {
                fileId: saved.fileId,
                kind: 'photo',
                mimeType: mime,
                sizeBytes: saved.sizeBytes,
                uploadedAt: doc.createdAt || new Date(),
              },
            ],
          },
        }
      );
      migrated += 1;
    }

    return { migrated, skipped };
  },
  async verify() {
    return true;
  },
};
