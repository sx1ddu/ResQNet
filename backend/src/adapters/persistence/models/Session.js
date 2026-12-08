const mongoose = require('mongoose');

const { Schema } = mongoose;
const { ObjectId } = Schema.Types;

const sessionSchema = new Schema(
  {
    _id: { type: String, required: true },
    user: { type: ObjectId, ref: 'User', required: true },
    tokenHash: { type: String, required: true },
    previousTokenHash: { type: String, default: null },
    rotatedAt: { type: Date, default: null },
    status: { type: String, enum: ['active', 'revoked'], default: 'active', required: true },
    revokedReason: {
      type: String,
      enum: ['logout', 'logout_all', 'reuse_detected', 'password_changed', 'role_changed', 'suspended', 'admin', 'evicted', null],
      default: null,
    },
    createdAt: { type: Date, required: true },
    lastUsedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    absoluteExpiresAt: { type: Date, required: true },
    userAgent: { type: String, maxlength: 200, default: '' },
    ipHash: { type: String, default: '' },
  },
  { versionKey: false }
);

sessionSchema.index({ user: 1, status: 1 });
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.models.Session || mongoose.model('Session', sessionSchema);
