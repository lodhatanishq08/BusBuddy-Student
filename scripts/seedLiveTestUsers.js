import dotenv from 'dotenv'
import mongoose from 'mongoose'
import { connectDatabase } from '../server/src/config/db.js'
import { Student } from '../server/src/models/Student.js'
import { User } from '../server/src/models/User.js'

dotenv.config()

const liveUsers = [
  '9',
  '10',
  '11',
  '12',
  '13',
].map((busId) => ({
  name: `Bus ${busId} Tracker Student`,
  email: `tracker.bus${busId}@busbuddy.local`,
  password: 'Student@12345',
  studentCode: `STU-BUS-${busId}`,
  busId,
  routeId: 'ROUTE-CURRENT',
  pinnedStopId: 'custom',
}))

const usingMongo = await connectDatabase()

if (!usingMongo) {
  console.error('MongoDB is not reachable. Check MONGO_URI, Atlas IP allowlist, database user, and network access.')
  process.exit(1)
}

for (const liveUser of liveUsers) {
  const user = await User.findOneAndUpdate(
    { email: liveUser.email },
    {
      $set: {
        name: liveUser.name,
        email: liveUser.email,
        role: 'student',
        passwordHash: await User.hashPassword(liveUser.password),
      },
    },
    { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true },
  )

  await Student.findOneAndUpdate(
    { userId: user._id },
    {
      $set: {
        userId: user._id,
        name: liveUser.name,
        email: liveUser.email,
        studentCode: liveUser.studentCode,
        busId: liveUser.busId,
        routeId: liveUser.routeId,
        pinnedStopId: liveUser.pinnedStopId,
        stopAlias: '',
        customPin: null,
      },
    },
    { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true },
  )

  console.log(`Seeded ${liveUser.email} -> ${liveUser.busId}/${liveUser.pinnedStopId}`)
}

await mongoose.disconnect()
