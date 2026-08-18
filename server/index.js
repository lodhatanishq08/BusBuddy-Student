import cors from 'cors'
import dotenv from 'dotenv'
import express from 'express'
import helmet from 'helmet'
import morgan from 'morgan'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { connectDatabase } from './src/config/db.js'
import { authRequired, signToken } from './src/middleware/auth.js'
import { Student } from './src/models/Student.js'
import { User } from './src/models/User.js'
import { loginSchema, preferenceSchema, registerSchema } from './src/validation.js'
import { memoryStore } from './src/memoryStore.js'

dotenv.config()

const app = express()
const port = process.env.PORT || 5050
const usingMongo = await connectDatabase()
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const distPath = path.resolve(__dirname, '..', 'dist')
const backendApiOrigin = originFromUrl(process.env.VITE_API_BASE_URL)
const backendWsOrigin = originFromUrl(process.env.VITE_WS_URL)

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        fontSrc: ["'self'", 'https:', 'data:'],
        formAction: ["'self'"],
        frameAncestors: ["'self'"],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:', 'https://*.googleapis.com', 'https://*.gstatic.com'],
        objectSrc: ["'none'"],
        scriptSrc: [
          "'self'",
          "'unsafe-inline'",
          'https://maps.googleapis.com',
          'https://maps.gstatic.com',
          'https://apis.google.com',
        ],
        scriptSrcElem: [
          "'self'",
          "'unsafe-inline'",
          'https://maps.googleapis.com',
          'https://maps.gstatic.com',
          'https://apis.google.com',
        ],
        scriptSrcAttr: ["'none'"],
        styleSrc: ["'self'", 'https:', "'unsafe-inline'"],
        connectSrc: [
          "'self'",
          backendApiOrigin,
          backendWsOrigin,
          'https://*.googleapis.com',
          'https://*.firebaseio.com',
          'wss://*.firebaseio.com',
        ].filter(Boolean),
        upgradeInsecureRequests: [],
      },
    },
  }),
)
app.use(cors({ origin: process.env.CLIENT_ORIGIN || true }))
app.use(express.json({ limit: '1mb' }))
app.use(morgan('dev'))

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, database: usingMongo ? 'mongodb' : 'memory' })
})

app.post('/api/auth/firebase', authRequired, async (req, res, next) => {
  try {
    if (!usingMongo) {
      return res.status(503).json({ message: 'MongoDB is required for Firebase student profiles.' })
    }

    if (!req.user.firebase || !req.user.email) {
      return res.status(401).json({ message: 'A valid Firebase Auth email session is required.' })
    }

    const email = req.user.email.toLowerCase()
    const displayName = req.body.name || req.user.name || email.split('@')[0]

    const user = await User.findOneAndUpdate(
      { $or: [{ firebaseUid: req.user.sub }, { email }] },
      {
        $set: {
          firebaseUid: req.user.sub,
          name: displayName,
          email,
          role: 'student',
        },
        $setOnInsert: {
          passwordHash: `firebase:${req.user.sub}`,
        },
      },
      { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true },
    )

    let student = await Student.findOne({ userId: user._id })

    if (!student) {
      student = await Student.create({
        userId: user._id,
        name: displayName,
        email,
        studentCode: req.body.studentCode || '',
        busId: req.body.busId || '9',
        routeId: req.body.routeId || 'ROUTE-CURRENT',
        pinnedStopId: req.body.pinnedStopId || 'custom',
      })
    } else {
      const profileUpdates = {
        name: displayName,
        email,
      }

      if (req.body.studentCode) profileUpdates.studentCode = req.body.studentCode
      if (req.body.busId) profileUpdates.busId = req.body.busId

      student = await Student.findOneAndUpdate(
        { _id: student._id },
        { $set: profileUpdates },
        { returnDocument: 'after', runValidators: true },
      )
    }

    res.json({ student: student.toClient() })
  } catch (error) {
    next(error)
  }
})

app.post('/api/auth/register', async (req, res, next) => {
  try {
    const payload = registerSchema.parse(req.body)
    const existing = usingMongo
      ? await User.findOne({ email: payload.email })
      : memoryStore.findUserByEmail(payload.email)

    if (existing) {
      return res.status(409).json({ message: 'A student already exists for this email.' })
    }

    if (!usingMongo) {
      const session = await memoryStore.register(payload)
      return res.status(201).json(session)
    }

    const user = await User.create({
      name: payload.name,
      email: payload.email,
      passwordHash: await User.hashPassword(payload.password),
      role: 'student',
    })

    const student = await Student.create({
      userId: user._id,
      name: payload.name,
      email: payload.email,
      studentCode: payload.studentCode,
      busId: payload.busId,
      routeId: payload.routeId,
      pinnedStopId: payload.pinnedStopId,
    })

    res.status(201).json({ token: signToken(user), student: student.toClient() })
  } catch (error) {
    next(error)
  }
})

app.post('/api/auth/login', async (req, res, next) => {
  try {
    const payload = loginSchema.parse(req.body)

    if (!usingMongo) {
      const session = await memoryStore.login(payload)
      if (!session) return res.status(401).json({ message: 'Invalid email or password.' })
      return res.json(session)
    }

    const user = await User.findOne({ email: payload.email })
    if (!user || !(await user.verifyPassword(payload.password))) {
      return res.status(401).json({ message: 'Invalid email or password.' })
    }

    const student = await Student.findOne({ userId: user._id })
    if (!student) return res.status(404).json({ message: 'Student profile not found.' })

    res.json({ token: signToken(user), student: student.toClient() })
  } catch (error) {
    next(error)
  }
})

app.get('/api/students/me', authRequired, async (req, res, next) => {
  try {
    if (!usingMongo) {
      return res.json({ student: memoryStore.findStudentByUserId(req.user.sub) })
    }

    const student = await findStudentForRequest(req.user)
    if (!student) return res.status(404).json({ message: 'Student profile not found.' })
    res.json({ student: student.toClient() })
  } catch (error) {
    next(error)
  }
})

app.patch('/api/students/me/preferences', authRequired, async (req, res, next) => {
  try {
    const payload = preferenceSchema.parse(req.body)

    if (!usingMongo) {
      const student = memoryStore.updateStudent(req.user.sub, payload)
      return res.json({ student })
    }

    const currentStudent = await findStudentForRequest(req.user)
    if (!currentStudent) return res.status(404).json({ message: 'Student profile not found.' })

    const student = await Student.findOneAndUpdate(
      { _id: currentStudent._id },
      { $set: payload },
      { new: true, runValidators: true },
    )

    if (!student) return res.status(404).json({ message: 'Student profile not found.' })
    res.json({ student: student.toClient() })
  } catch (error) {
    next(error)
  }
})

app.use(
  express.static(distPath, {
    setHeaders(res, servedPath) {
      if (servedPath.endsWith('index.html') || servedPath.endsWith('sw.js') || servedPath.endsWith('manifest.webmanifest')) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate')
        return
      }

      if (servedPath.includes(`${path.sep}assets${path.sep}`)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      }
    },
  }),
)

app.get(/^(?!\/api).*/, (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate')
  res.sendFile(path.join(distPath, 'index.html'))
})

app.use((error, _req, res, _next) => {
  if (error.name === 'ZodError') {
    return res.status(400).json({ message: error.issues[0]?.message || 'Invalid request.' })
  }

  console.error(error)
  res.status(500).json({ message: 'Something went wrong.' })
})

app.listen(port, () => {
  console.log(`BusBuddy Student API listening on http://localhost:${port}`)
})

function originFromUrl(value) {
  if (!value) return null

  try {
    return new URL(value).origin
  } catch {
    return null
  }
}

async function findStudentForRequest(user) {
  if (user.firebase) {
    const profileUser = await User.findOne({
      $or: [{ firebaseUid: user.sub }, { email: user.email }],
    })

    if (!profileUser) return null
    return Student.findOne({ userId: profileUser._id })
  }

  return Student.findOne({ userId: user.sub })
}
