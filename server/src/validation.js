import { z } from 'zod'

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name is required.'),
  email: z.email('A valid email is required.').toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
  studentCode: z.string().trim().optional().default(''),
  busId: z.string().trim().min(2, 'Bus ID is required.'),
  routeId: z.string().trim().optional().default('ROUTE-LAKE-01'),
  pinnedStopId: z.string().trim().optional().default('stop-2'),
})

export const loginSchema = z.object({
  email: z.email('A valid email is required.').toLowerCase(),
  password: z.string().min(1, 'Password is required.'),
})

export const preferenceSchema = z.object({
  pinnedStopId: z.string().trim().optional(),
  stopAlias: z.string().trim().max(50).optional(),
  customPin: z
    .object({
      lat: z.number(),
      lng: z.number(),
    })
    .nullable()
    .optional(),
})
