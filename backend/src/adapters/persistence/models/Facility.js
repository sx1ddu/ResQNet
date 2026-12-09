const mongoose = require('mongoose');

const { Schema } = mongoose;
const { ObjectId } = Schema.Types;

const facilitySchema = new Schema(
  {
    type: { type: String, enum: ['shelter', 'hospital'], required: true },
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 160 },
    location: {
      type: { type: String, enum: ['Point'], required: true, default: 'Point' },
      coordinates: { type: [Number], required: true },
      address: { type: String, trim: true, maxlength: 300, default: '' },
    },
    capacityTotal: {
      type: Number,
      required: true,
      min: 1,
      max: 100000,
      validate: { validator: Number.isInteger, message: 'capacityTotal must be an integer' },
    },
    capacityUsed: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: [
        { validator: Number.isInteger, message: 'capacityUsed must be an integer' },
        {
          // Cross-field check only applies when validating a whole document (create/save).
          // In update validators (findOneAndUpdate + runValidators) `this` is the Query or
          // undefined, so `this.capacityTotal` is not the stored total; the occupancy service
          // enforces the bound atomically for updates instead.
          validator(val) {
            if (!this || !(this instanceof mongoose.Document)) return true;
            return val <= this.capacityTotal;
          },
          message: 'capacityUsed exceeds capacityTotal',
        },
      ],
    },
    status: { type: String, enum: ['operational', 'full', 'closed'], default: 'operational' },
    statusMode: { type: String, enum: ['auto', 'manual_closed'], default: 'auto' },
    resources: {
      type: [String],
      default: [],
      validate: [(a) => a.length <= 30 && a.every((r) => typeof r === 'string' && r.length <= 60), 'invalid resources'],
    },
    contactPhone: { type: String, trim: true, maxlength: 32, default: '' },
    managedBy: { type: ObjectId, ref: 'User', default: null },
    revision: { type: Number, default: 0, min: 0, required: true },
    isDemoData: { type: Boolean, default: false },
  },
  { timestamps: true }
);

facilitySchema.index({ location: '2dsphere' });
facilitySchema.index({ managedBy: 1 }, { unique: true, partialFilterExpression: { managedBy: { $type: 'objectId' } } });
facilitySchema.index({ type: 1, status: 1 });

module.exports = mongoose.models.Facility || mongoose.model('Facility', facilitySchema);
