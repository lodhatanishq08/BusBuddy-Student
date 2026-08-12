import mongoose from 'mongoose'

const studentSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    studentCode: { type: String, default: '', trim: true },
    busId: { type: String, required: true, enum: ['9', '10', '11', '12', '13'], trim: true },
    routeId: { type: String, default: 'ROUTE-CURRENT', trim: true },
    pinnedStopId: { type: String, default: 'stop-2', trim: true },
    stopAlias: { type: String, default: '', trim: true },
    customPin: {
      lat: Number,
      lng: Number,
    },
  },
  { timestamps: true },
)

studentSchema.methods.toClient = function toClient() {
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email,
    studentCode: this.studentCode,
    busId: this.busId,
    routeId: this.routeId,
    pinnedStopId: this.pinnedStopId,
    stopAlias: this.stopAlias,
    customPin: Number.isFinite(this.customPin?.lat) && Number.isFinite(this.customPin?.lng) ? this.customPin : null,
  }
}

export const Student = mongoose.model('Student', studentSchema)
