import jwt from 'jsonwebtoken'

const jwtSecret = process.env.JWT_SECRET || 'local-dev-secret-change-me'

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

export function authRequired(req, res, next) {
  const header = req.headers.authorization || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : null

  if (!token) {
    return res.status(401).json({ message: 'Authentication required.' })
  }

  try {
    req.user = jwt.verify(token, jwtSecret)
    next()
  } catch {
    res.status(401).json({ message: 'Invalid or expired session.' })
  }
}
