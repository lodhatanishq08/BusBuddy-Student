import jwt from 'jsonwebtoken'
import crypto from 'node:crypto'

const jwtSecret = process.env.JWT_SECRET || 'local-dev-secret-change-me'
const firebaseProjectId = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || 'bus-driver-8ae9e'
const certsUrl = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
let cachedCerts = null
let certsExpireAt = 0

export function signToken(user) {
  return jwt.sign(
    {
      sub: user._id?.toString?.() || user.id,
      email: user.email,
      role: user.role,
    },
    jwtSecret,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' },
  )
}

export async function authRequired(req, res, next) {
  const header = req.headers.authorization || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : null

  if (!token) {
    return res.status(401).json({ message: 'Authentication required.' })
  }

  try {
    req.user = await verifyFirebaseIdToken(token)
    next()
  } catch {
    try {
      req.user = jwt.verify(token, jwtSecret)
      next()
    } catch {
      res.status(401).json({ message: 'Invalid or expired Firebase session.' })
    }
  }
}

async function verifyFirebaseIdToken(token) {
  const [encodedHeader, encodedPayload, encodedSignature] = token.split('.')
  if (!encodedHeader || !encodedPayload || !encodedSignature) throw new Error('Malformed token.')

  const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8'))
  const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'))

  if (header.alg !== 'RS256') throw new Error('Unexpected Firebase token algorithm.')
  if (!header.kid) throw new Error('Firebase token missing key id.')
  if (payload.aud !== firebaseProjectId) throw new Error('Firebase token audience mismatch.')
  if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) throw new Error('Firebase token issuer mismatch.')
  if (!payload.sub || typeof payload.sub !== 'string') throw new Error('Firebase token subject missing.')
  if (payload.exp * 1000 <= Date.now()) throw new Error('Firebase token expired.')

  const certs = await getFirebaseCerts()
  const cert = certs[header.kid]
  if (!cert) throw new Error('Firebase token key not found.')

  const verifier = crypto.createVerify('RSA-SHA256')
  verifier.update(`${encodedHeader}.${encodedPayload}`)
  verifier.end()

  if (!verifier.verify(cert, encodedSignature, 'base64url')) {
    throw new Error('Firebase token signature invalid.')
  }

  return {
    sub: payload.user_id || payload.sub,
    email: payload.email || '',
    name: payload.name || '',
    role: 'student',
    firebase: true,
  }
}

async function getFirebaseCerts() {
  if (cachedCerts && certsExpireAt > Date.now()) return cachedCerts

  const response = await fetch(certsUrl)
  if (!response.ok) throw new Error('Could not load Firebase public keys.')

  const cacheControl = response.headers.get('cache-control') || ''
  const maxAge = Number(cacheControl.match(/max-age=(\d+)/)?.[1] || 3600)
  cachedCerts = await response.json()
  certsExpireAt = Date.now() + maxAge * 1000
  return cachedCerts
}
