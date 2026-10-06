'use strict';

const { z } = require('zod');

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine(
    (v) => {
      const [y, m, d] = v.split('-').map(Number);
      if (m < 1 || m > 12 || d < 1 || d > 31) return false;
      const dt = new Date(Date.UTC(y, m - 1, d));
      return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
    },
    { message: 'Invalid calendar date' }
  );

const eventCreateSchema = z.object({
  title: z.string().min(3).max(200).trim(),
  description: z.string().min(1).max(10000),
  bannerUrl: z.string().url().max(1000).nullable().optional(),
  eventDate: dateString.nullable().optional(),
  startTime: z.string().datetime({ offset: true }).nullable().optional(),
  endTime: z.string().datetime({ offset: true }).nullable().optional(),
  location: z.string().trim().max(300).nullable().optional(),
  registrationInfo: z.record(z.any()).optional().default({}),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED', 'CANCELLED']).default('DRAFT'),
});

const eventUpdateSchema = z.object({
  title: z.string().min(3).max(200).trim().optional(),
  description: z.string().min(1).max(10000).optional(),
  bannerUrl: z.string().url().max(1000).nullable().optional(),
  eventDate: dateString.nullable().optional(),
  startTime: z.string().datetime({ offset: true }).nullable().optional(),
  endTime: z.string().datetime({ offset: true }).nullable().optional(),
  location: z.string().trim().max(300).nullable().optional(),
  registrationInfo: z.record(z.any()).optional(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED', 'CANCELLED']).optional(),
});

const publicListQuerySchema = z.object({
  search: z.string().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  upcoming: z.coerce.boolean().optional(),
  past: z.coerce.boolean().optional(),
  from: dateString.optional(),
  to: dateString.optional(),
});

module.exports = { eventCreateSchema, eventUpdateSchema, publicListQuerySchema };
