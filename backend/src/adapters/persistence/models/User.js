const mongoose = require('mongoose');
const { ROLES } = require('../../../domain/identity/roles');

const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;

const verificationHistorySchema = new Schema(
  {
    status: { type: String, enum: ['pending', 'approved', 'rejected'], required: true },
    note: { type: String, maxlength: 500, default: '' },
    by: { type: ObjectId, ref: 'User', default: null },
    at: { type: Date, required: true },
  },
  { _id: false }
);

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    password: { type: String, required: true, select: false },
    passwordChangedAt: { type: Date, default: null },
    role: { type: String, enum: ROLES, required: true, default: 'citizen' },
    accountStatus: { type: String, enum: ['active', 'suspended'], default: 'active' },
    organizationName: { type: String, trim: true, maxlength: 160, default: '' },
    phone: { type: String, trim: true, maxlength: 32, default: '' },
    baseLocation: {
      type: { type: String, enum: ['Point'] },
      coordinates: { type: [Number], default: undefined },
    },
    verification: {
      status: {
        type: String,
        enum: ['not_required', 'not_submitted', 'pending', 'approved', 'rejected'],
        required: true,
        default: 'not_required',
      },
      document: {
        fileId: { type: ObjectId, default: null },
        fileName: { type: String, maxlength: 200, default: '' },
        mimeType: { type: String, enum: ['image/png', 'image/jpeg', 'application/pdf'] },
        sizeBytes: { type: Number, max: 5 * 1024 * 1024 },
        uploadedAt: { type: Date },
      },
      reviewedBy: { type: ObjectId, ref: 'User', default: null },
      reviewedAt: { type: Date, default: null },
      reviewNote: { type: String, maxlength: 500, default: '' },
      history: { type: [verificationHistorySchema], default: [] },
    },
    isDemoData: { type: Boolean, default: false },
    // Per-team serialisation counter for self-claims. Each claim transaction increments it first,
    // so two concurrent claims by the same team conflict and are retried one after the other
    // (keeps the MAX_ACTIVE_ASSIGNMENTS check race-free).
    claimSeq: { type: Number, default: 0, select: false },
    // Deprecated compatibility fields (select: false)
    verificationDocument: { type: Mixed, select: false },
    refreshTokenHash: { type: String, select: false },
    location: { type: Mixed, select: false },
    safetyStatus: { type: String, select: false },
  },
  { timestamps: true }
);

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ role: 1, 'verification.status': 1, createdAt: 1 });
userSchema.index({ isDemoData: 1 });

userSchema.set('toJSON', {
  transform(_doc, ret) {
    delete ret.password;
    delete ret.refreshTokenHash;
    delete ret.verificationDocument;
    delete ret.location;
    delete ret.safetyStatus;
    if (ret.verification?.document) {
      delete ret.verification.document.fileId;
    }
    return ret;
  },
});

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
