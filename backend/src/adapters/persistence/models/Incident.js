const mongoose = require('mongoose');
const {
  STATUSES,
  LEVELS,
  CATEGORIES,
  LEGACY_INCIDENT_TYPES,
  RESOLUTION_CODES,
  TIMELINE_EVENT_TYPES,
} = require('../../../domain/incident/incident.constants');

const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;

const overrideSchema = new Schema(
  {
    value: { type: String, required: true },
    by: { type: ObjectId, ref: 'User', required: true },
    at: { type: Date, required: true },
    reason: { type: String, maxlength: 500, required: true },
  },
  { _id: false }
);

const timelineEntrySchema = new Schema(
  {
    eventType: { type: String, enum: TIMELINE_EVENT_TYPES, required: true },
    fromStatus: { type: String, enum: [...STATUSES, null], default: null },
    toStatus: { type: String, enum: [...STATUSES, null], default: null },
    actor: { type: ObjectId, ref: 'User', default: null },
    actorRole: { type: String, default: 'system' },
    reason: { type: String, maxlength: 500, default: null },
    data: { type: Mixed, default: undefined },
    at: { type: Date, required: true },
  },
  { _id: true }
);

const attachmentSchema = new Schema(
  {
    fileId: { type: ObjectId, required: true },
    kind: { type: String, enum: ['photo'], default: 'photo' },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    uploadedAt: { type: Date, required: true },
  },
  { _id: false }
);

const incidentSchema = new Schema(
  {
    type: { type: String, enum: LEGACY_INCIDENT_TYPES, default: 'incident_report' },
    title: { type: String, required: true, trim: true, minlength: 3, maxlength: 160 },
    description: { type: String, required: true, trim: true, minlength: 10, maxlength: 5000 },
    category: { type: String, enum: CATEGORIES, required: true, default: 'other' },
    categoryAssessment: {
      reported: { type: String, enum: [...CATEGORIES, null], default: null },
      suggested: { type: String, enum: [...CATEGORIES, null], default: null },
      override: { type: overrideSchema, default: null },
    },
    severity: { type: String, enum: LEVELS, required: true, default: 'medium' },
    severityAssessment: {
      reported: { type: String, enum: [...LEVELS, null], default: null },
      sosFloor: { type: String, enum: [...LEVELS, null], default: null },
      suggested: { type: String, enum: [...LEVELS, null], default: null },
      suggestedBy: { type: String, enum: ['rules', 'ai', null], default: null },
      override: { type: overrideSchema, default: null },
      source: {
        type: String,
        enum: ['reporter', 'sos_floor', 'classifier', 'eoc', 'default'],
        required: true,
        default: 'default',
      },
    },
    status: { type: String, enum: STATUSES, default: 'reported', required: true },
    revision: { type: Number, default: 0, min: 0, required: true },
    // Write-lock counter touched on the merge *target* inside the merge transaction, so two
    // crossed merges (A->B and B->A) conflict instead of both committing. Not part of any view.
    mergeSeq: { type: Number, default: 0, select: false },
    location: {
      type: { type: String, enum: ['Point'], required: true, default: 'Point' },
      coordinates: { type: [Number], required: true },
      address: { type: String, trim: true, maxlength: 300, default: '' },
      source: { type: String, enum: ['gps', 'pin', 'address', 'demo', 'legacy'], required: true, default: 'gps' },
      accuracyMeters: { type: Number, min: 0, max: 100000 },
    },
    reporterLocation: {
      type: {
        coordinates: [Number],
        accuracyMeters: Number,
        capturedAt: Date,
      },
      default: null,
    },
    reportedBy: { type: ObjectId, ref: 'User', required: true },
    assignedTeam: { type: ObjectId, ref: 'User', default: null },
    assignment: {
      type: {
        method: { type: String, enum: ['claim', 'eoc'] },
        assignedBy: { type: ObjectId, ref: 'User' },
        assignedAt: Date,
        previousTeam: { type: ObjectId, ref: 'User', default: null },
      },
      default: null,
    },
    duplicateSuggestion: {
      type: {
        candidateId: { type: ObjectId, ref: 'Incident' },
        score: Number,
        components: {
          text: Number,
          distance: Number,
          time: Number,
        },
        status: { type: String, enum: ['open', 'confirmed', 'dismissed'] },
        suggestedAt: Date,
        decidedBy: { type: ObjectId, ref: 'User' },
        decidedAt: Date,
        reason: String,
      },
      default: null,
    },
    duplicateOf: { type: ObjectId, ref: 'Incident', default: null },
    crowdSummary: {
      confirmCount: { type: Number, default: 0 },
      disputeCount: { type: Number, default: 0 },
      confirmVoters: { type: Number, default: 0 },
      disputeVoters: { type: Number, default: 0 },
      wilsonConfirmLB: { type: Number, default: 0 },
      wilsonDisputeLB: { type: Number, default: 0 },
      updatedAt: { type: Date, default: null },
    },
    authorityVerification: {
      status: { type: String, enum: ['pending', 'confirmed', 'rejected'], default: 'pending' },
      decidedBy: { type: ObjectId, ref: 'User', default: null },
      decidedByRole: { type: String, default: null },
      decidedAt: { type: Date, default: null },
      note: { type: String, maxlength: 500, default: '' },
    },
    verification: {
      modelVersion: { type: Number, default: 2 },
      signals: {
        proximity: { type: Number, default: 0.5 },
        proximityMeters: { type: Number, default: null },
        reputation: { type: Number, default: 0.5 },
        crowd: { type: Number, default: 0.5 },
        authority: { type: Number, default: 0.5 },
        classifier: { type: Number, default: 0.5 },
      },
      trustScore: { type: Number, min: 0, max: 100, required: true, default: 50 },
      trustState: {
        type: String,
        enum: ['unverified', 'suspicious', 'verified', 'highly_trusted'],
        required: true,
        default: 'unverified',
      },
      computedAt: { type: Date, default: null },
    },
    escalated: { type: Boolean, default: false, required: true },
    aiAnalysis: {
      status: { type: String, enum: ['pending', 'completed', 'failed', 'skipped'], default: 'skipped' },
      provider: { type: String, default: 'rules' },
      model: { type: String, default: null },
      summary: { type: String, maxlength: 500, default: '' },
      suggestedSeverity: { type: String, enum: [...LEVELS, null], default: null },
      suggestedCategory: { type: String, enum: [...CATEGORIES, null], default: null },
      confidence: { type: Number, min: 0, max: 100, default: 50 },
      generatedAt: { type: Date, default: null },
      errorCode: { type: String, default: null },
      attempts: { type: Number, default: 0 },
      latencyMs: { type: Number, default: null },
    },
    resourcePlan: {
      resources: [{ _id: false, name: String, qty: Number }],
      etaMinutes: Number,
      basis: { category: String, severity: String },
      rulesVersion: { type: Number, default: 1 },
    },
    attachments: {
      type: [attachmentSchema],
      default: [],
      validate: [(a) => a.length <= 3, 'Maximum 3 attachments allowed'],
    },
    resolution: {
      type: {
        code: { type: String, enum: RESOLUTION_CODES, required: true },
        note: { type: String, maxlength: 500, default: '' },
        by: { type: ObjectId, ref: 'User', required: true },
        at: { type: Date, required: true },
      },
      default: null,
    },
    idempotencyKey: {
      type: String,
      match: /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    },
    timeline: { type: [timelineEntrySchema], default: [] },
    isDemoData: { type: Boolean, default: false },
  },
  { timestamps: true }
);

// 8 Query-driven indexes (Index_Strategy.md §2)
incidentSchema.index({ location: '2dsphere' }); // I1
incidentSchema.index({ status: 1, createdAt: -1, _id: -1 }); // I2
incidentSchema.index({ createdAt: -1, _id: -1 }); // I3
incidentSchema.index({ reportedBy: 1, createdAt: -1, _id: -1 }); // I4
incidentSchema.index(
  { assignedTeam: 1, status: 1, updatedAt: -1 },
  { partialFilterExpression: { assignedTeam: { $type: 'objectId' } } }
); // I5
incidentSchema.index(
  { escalated: 1, createdAt: -1 },
  { partialFilterExpression: { escalated: true } }
); // I6
incidentSchema.index(
  { reportedBy: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
); // I7
incidentSchema.index(
  { duplicateOf: 1 },
  { partialFilterExpression: { duplicateOf: { $type: 'objectId' } } }
); // I8

incidentSchema.set('toJSON', {
  transform() {
    throw new Error('Use incidentPresenter; raw incident serialisation is forbidden');
  },
});

module.exports = mongoose.models.Incident || mongoose.model('Incident', incidentSchema);
