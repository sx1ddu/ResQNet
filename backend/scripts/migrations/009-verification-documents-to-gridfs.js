const { createGridFsStorage } = require('../../src/adapters/storage/gridFsStorage');
const { detectMimeFromMagic, sanitiseFilename } = require('../../src/application/files/fileService');

module.exports = {
  id: '009-verification-documents-to-gridfs',
  description: 'Migrate base64 verificationDocument.dataUrl blobs into GridFS uploads bucket',
  async up(db, { dryRun }) {
    const users = db.collection('users');
    const filter = {
      'verificationDocument.dataUrl': { $type: 'string', $ne: '' },
      'verification.document.fileId': null,
    };
    if (dryRun) {
      return { wouldMigrate: await users.countDocuments(filter) };
    }

    const storage = createGridFsStorage(db);
    let migrated = 0;
    let skipped = 0;
    const cursor = users.find(filter).batchSize(50);

    for await (const u of cursor) {
      const dataUrl = u.verificationDocument?.dataUrl || '';
      const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (!m) {
        skipped += 1;
        continue;
      }
      const buf = Buffer.from(m[2], 'base64');
      const mime = detectMimeFromMagic(buf);
      if (!mime || !['image/png', 'image/jpeg', 'application/pdf'].includes(mime)) {
        skipped += 1;
        continue;
      }
      const fileName = sanitiseFilename(u.verificationDocument?.fileName || `verification-${u._id}`);
      const saved = await storage.put(buf, {
        filename: fileName,
        mimeType: mime,
        metadata: {
          owner: String(u._id),
          purpose: 'verification_document',
          linkedTo: `user:${u._id}`,
          uploadedAt: u.verificationDocument?.uploadedAt || new Date(),
        },
      });
      await users.updateOne(
        { _id: u._id },
        {
          $set: {
            'verification.document': {
              fileId: saved.fileId,
              fileName,
              mimeType: mime,
              sizeBytes: saved.sizeBytes,
              uploadedAt: u.verificationDocument?.uploadedAt || new Date(),
            },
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
