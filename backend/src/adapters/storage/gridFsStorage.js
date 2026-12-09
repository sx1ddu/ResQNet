const mongoose = require('mongoose');
const { GridFSBucket, ObjectId } = mongoose.mongo;
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const { NotFoundError } = require('../../shared/errors');

function createGridFsStorage(getDb) {
  function getBucket() {
    const db = typeof getDb === 'function' ? getDb() : getDb;
    if (!db) throw new Error('Database not connected for GridFS');
    return new GridFSBucket(db, { bucketName: 'uploads' });
  }

  function filesCol() {
    const db = typeof getDb === 'function' ? getDb() : getDb;
    return db.collection('uploads.files');
  }

  return {
    async ensureIndexes() {
      await filesCol().createIndex({ 'metadata.owner': 1, uploadDate: -1 });
    },

    async totalBytes() {
      const [agg] = await filesCol()
        .aggregate([{ $group: { _id: null, total: { $sum: '$length' } } }])
        .toArray();
      return agg?.total || 0;
    },

    async put(bufferOrStream, { filename, mimeType, metadata = {} }) {
      const bucket = getBucket();
      const buf = Buffer.isBuffer(bufferOrStream) ? bufferOrStream : await streamToBuffer(bufferOrStream);
      const sha256 = crypto.createHash('sha256').update(buf).digest('hex');

      const uploadStream = bucket.openUploadStream(filename, {
        contentType: mimeType,
        metadata: { ...metadata, mimeType, sha256 },
      });

      await new Promise((resolve, reject) => {
        Readable.from(buf).pipe(uploadStream).on('error', reject).on('finish', resolve);
      });

      return {
        fileId: uploadStream.id,
        sizeBytes: buf.length,
        sha256,
      };
    },

    async stat(fileId) {
      let oid;
      try {
        oid = typeof fileId === 'string' ? new ObjectId(fileId) : fileId;
      } catch {
        return null;
      }
      const doc = await filesCol().findOne({ _id: oid });
      if (!doc) return null;
      return {
        fileId: doc._id,
        filename: doc.filename,
        sizeBytes: doc.length,
        mimeType: doc.metadata?.mimeType || doc.contentType || 'application/octet-stream',
        metadata: doc.metadata || {},
        uploadDate: doc.uploadDate,
      };
    },

    openReadStream(fileId) {
      let oid;
      try {
        oid = typeof fileId === 'string' ? new ObjectId(fileId) : fileId;
      } catch {
        throw new NotFoundError('FILE_NOT_FOUND', 'File not found');
      }
      return getBucket().openDownloadStream(oid);
    },

    async updateMetadata(fileId, patch) {
      const oid = typeof fileId === 'string' ? new ObjectId(fileId) : fileId;
      const sets = {};
      for (const [k, v] of Object.entries(patch)) {
        sets[`metadata.${k}`] = v;
      }
      await filesCol().updateOne({ _id: oid }, { $set: sets });
    },

    // Atomically sets metadata only if `expected` still matches (used to link a file exactly once).
    async updateMetadataIf(fileId, expected, patch) {
      let oid;
      try {
        oid = typeof fileId === 'string' ? new ObjectId(fileId) : fileId;
      } catch {
        return false;
      }
      const filter = { _id: oid };
      for (const [k, v] of Object.entries(expected)) filter[`metadata.${k}`] = v;
      const sets = {};
      for (const [k, v] of Object.entries(patch)) sets[`metadata.${k}`] = v;
      const res = await filesCol().updateOne(filter, { $set: sets });
      return res.modifiedCount === 1;
    },

    async delete(fileId) {
      if (!fileId) return;
      let oid;
      try {
        oid = typeof fileId === 'string' ? new ObjectId(fileId) : fileId;
      } catch {
        return;
      }
      try {
        await getBucket().delete(oid);
      } catch {
        // idempotent delete
      }
    },

    async findOrphans(olderThanDate) {
      return filesCol()
        .find({ 'metadata.linkedTo': null, uploadDate: { $lt: olderThanDate } })
        .project({ _id: 1 })
        .toArray();
    },
  };
}

async function streamToBuffer(readable) {
  const chunks = [];
  for await (const chunk of readable) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

module.exports = { createGridFsStorage };
