import { z } from 'zod'

const busIdSchema = z.enum(['9', '10', '11', '12', '13'], 'Bus must be one of 9, 10, 11, 12, or 13.')

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name is required.'),
  email: z.email('A valid email is required.').toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
  studentCode: z.string().trim().optional().default(''),
  busId: busIdSchema,
  routeId: z.string().trim().optional().default('ROUTE-CURRENT'),
  pinnedStopId: z.string().trim().optional().default('stop-2'),
})

export const loginSchema = z.object({
  email: z.email('A valid email is required.').toLowerCase(),
  password: z.string().min(1, 'Password is required.'),
})

export const preferenceSchema = z.object({
  busId: busIdSchema.optional(),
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
