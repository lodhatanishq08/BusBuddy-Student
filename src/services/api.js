import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
  timeout: 10000,
})

export function setAuthToken(token) {
  if (token) {
    api.defaults.headers.common.Authorization = `Bearer ${token}`
  } else {
    delete api.defaults.headers.common.Authorization
  }
}

export async function loginStudent(form) {
  const { data } = await api.post('/auth/login', {
    email: form.email,
    password: form.password,
  })
  return data
}

export async function registerStudent(form) {
  const { data } = await api.post('/auth/register', {
    name: form.name,
    email: form.email,
    password: form.password,
    studentCode: form.studentCode,
    busId: form.busId,
  })
  return data
}

export async function saveStudentPreferences(updates) {
  const { data } = await api.patch('/students/me/preferences', updates)
  return data
}
