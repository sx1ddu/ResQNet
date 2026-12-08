const mongoose = require('mongoose');

const { Schema } = mongoose;
const { ObjectId } = Schema.Types;

const incidentVoteSchema = new Schema(
  {
    incident: { type: ObjectId, ref: 'Incident', required: true },
    voter: { type: ObjectId, ref: 'User', required: true },
    vote: { type: String, enum: ['confirm', 'dispute'], required: true },
    weight: { type: Number, enum: [0.5, 1.0], required: true },
    claimedDistanceMeters: { type: Number, min: 0, default: null },
    voterRoleAtVote: { type: String, required: true },
  },
  { timestamps: true }
);

incidentVoteSchema.index({ incident: 1, voter: 1 }, { unique: true });
incidentVoteSchema.index({ voter: 1, createdAt: -1 });

module.exports = mongoose.models.IncidentVote || mongoose.model('IncidentVote', incidentVoteSchema);
