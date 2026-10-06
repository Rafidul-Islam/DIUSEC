'use strict';

const { z } = require('zod');

const memberSelfUpdateSchema = z.object({
  name: z.string().min(2).max(120).trim().optional(),
  phone: z.string().min(6).max(20).nullable().optional(),
  address: z.string().max(500).nullable().optional(),
  department: z.string().max(120).nullable().optional(),
  profile: z.record(z.any()).optional(),
});

const memberStatusSchema = z.object({
  status: z.enum(['PENDING', 'ACTIVE', 'REJECTED', 'SUSPENDED', 'INACTIVE']),
});

const memberListQuerySchema = z.object({
  status: z.enum(['PENDING', 'ACTIVE', 'REJECTED', 'SUSPENDED', 'INACTIVE']).optional(),
  search: z.string().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

module.exports = { memberSelfUpdateSchema, memberStatusSchema, memberListQuerySchema };
