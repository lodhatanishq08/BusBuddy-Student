import cors from 'cors'
import dotenv from 'dotenv'
import express from 'express'
import helmet from 'helmet'
import morgan from 'morgan'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

dotenv.config()

const app = express()
const port = process.env.PORT || 5050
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
  res.json({ ok: true, service: 'busbuddy-student-pwa' })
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
  console.log(`BusBuddy Student PWA listening on http://localhost:${port}`)
})

function originFromUrl(value) {
  if (!value) return null

  try {
    return new URL(value).origin
  } catch {
    return null
  }
}
