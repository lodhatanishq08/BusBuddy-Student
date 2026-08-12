import dotenv from 'dotenv'
import mongoose from 'mongoose'
import { connectDatabase } from '../server/src/config/db.js'
import { Student } from '../server/src/models/Student.js'

dotenv.config()

const usingMongo = await connectDatabase()

if (!usingMongo) {
  console.error('MongoDB is not reachable. Check MONGO_URI, Atlas IP allowlist, database user, and network access.')
  process.exit(1)
}

const result = await Student.updateMany({ busId: 'BUS001' }, { $set: { busId: '9', routeId: 'ROUTE-CURRENT' } })

console.log(`Migrated ${result.modifiedCount} student profile(s) from BUS001 to bus 9.`)

await mongoose.disconnect()
