import bcrypt from 'bcryptjs'
import { signToken } from './middleware/auth.js'

const users = new Map()
const students = new Map()

export const memoryStore = {
  findUserByEmail(email) {
    return [...users.values()].find((user) => user.email === email)
  },

  findStudentByUserId(userId) {
    return students.get(userId)
  },

  async register(payload) {
    const id = `user-${Date.now()}`
    const user = {
      id,
      _id: id,
      name: payload.name,
      email: payload.email,
      role: 'student',
      passwordHash: await bcrypt.hash(payload.password, 12),
    }
    const student = {
      id: `student-${Date.now()}`,
      name: payload.name,
      email: payload.email,
      studentCode: payload.studentCode,
      busId: payload.busId,
      routeId: payload.routeId,
      pinnedStopId: payload.pinnedStopId,
      stopAlias: '',
      customPin: null,
    }

    users.set(id, user)
    students.set(id, student)

    return { token: signToken(user), student }
  },

  async login(payload) {
    const user = this.findUserByEmail(payload.email)
    if (!user || !(await bcrypt.compare(payload.password, user.passwordHash))) return null
    return { token: signToken(user), student: students.get(user.id) }
  },

  updateStudent(userId, updates) {
    const current = students.get(userId)
    const next = { ...current, ...updates }
    students.set(userId, next)
    return next
  },
}
