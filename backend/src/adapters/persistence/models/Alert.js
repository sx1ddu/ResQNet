const mongoose = require('mongoose');

const { Schema } = mongoose;
const { ObjectId } = Schema.Types;

const alertSchema = new Schema(
  {
    message: { type: String, required: true, trim: true, minlength: 5, maxlength: 500 },
    severity: { type: String, enum: ['info', 'warning', 'critical'], default: 'warning' },
    issuedBy: { type: ObjectId, ref: 'User', required: true },
    active: { type: Boolean, default: true },
    expiresAt: { type: Date, default: null },
    dismissedBy: { type: ObjectId, ref: 'User', default: null },
    dismissedAt: { type: Date, default: null },
    idempotencyKey: { type: String, default: undefined },
    isDemoData: { type: Boolean, default: false },
  },
  { timestamps: true }
);

alertSchema.index({ active: 1, createdAt: -1 });
alertSchema.index({ isDemoData: 1 });
alertSchema.index(
  { issuedBy: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

module.exports = mongoose.models.Alert || mongoose.model('Alert', alertSchema);
