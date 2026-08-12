import dotenv from 'dotenv'
import mongoose from 'mongoose'
import { connectDatabase } from '../server/src/config/db.js'
import { Student } from '../server/src/models/Student.js'
import { User } from '../server/src/models/User.js'

dotenv.config()

const liveUsers = [
  {
    name: 'Live Tracker Student 1',
    email: 'tracker.student1@busbuddy.local',
    password: 'Student@12345',
    studentCode: 'STU-RT-001',
    busId: 'BUS001',
    routeId: 'ROUTE001',
    pinnedStopId: 'stop-2',
  },
  {
    name: 'Live Tracker Student 2',
    email: 'tracker.student2@busbuddy.local',
    password: 'Student@12345',
    studentCode: 'STU-RT-002',
    busId: 'BUS001',
    routeId: 'ROUTE001',
    pinnedStopId: 'stop-3',
  },
]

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
    { new: true, upsert: true, setDefaultsOnInsert: true },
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
    { new: true, upsert: true, setDefaultsOnInsert: true },
  )

  console.log(`Seeded ${liveUser.email} -> ${liveUser.busId}/${liveUser.pinnedStopId}`)
}

await mongoose.disconnect()
