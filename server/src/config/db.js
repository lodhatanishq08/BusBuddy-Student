import mongoose from 'mongoose'

export async function connectDatabase() {
  if (!process.env.MONGO_URI) {
    console.warn('MONGO_URI is not set. API is using a temporary in-memory auth store.')
    return false
  }

  try {
    await mongoose.connect(process.env.MONGO_URI, {
      dbName: process.env.MONGO_DB_NAME || 'busbuddy_student',
      serverSelectionTimeoutMS: Number(process.env.MONGO_CONNECT_TIMEOUT_MS || 8000),
    })

    console.log('MongoDB connected')
    return true
  } catch (error) {
    console.warn(`MongoDB connection failed: ${error.message}`)
    console.warn('API is falling back to a temporary in-memory auth store.')
    return false
  }
}
