'use strict';

const { z } = require('zod');

const uuid = z.string().uuid();
const pagination = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const adminRegistrationListQuery = pagination.extend({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional(),
  search: z.string().max(120).optional(),
});

const adminMemberListQuery = pagination.extend({
  status: z.enum(['PENDING', 'ACTIVE', 'REJECTED', 'SUSPENDED', 'INACTIVE']).optional(),
  search: z.string().max(120).optional(),
});

const adminEventListQuery = pagination.extend({
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED', 'CANCELLED']).optional(),
  search: z.string().max(120).optional(),
});

const reviewBody = z.object({ note: z.string().max(1000).nullable().optional() });
const memberStatusBody = z.object({
  status: z.enum(['PENDING', 'ACTIVE', 'REJECTED', 'SUSPENDED', 'INACTIVE']),
});
// Admin member info update: contact fields + email/institutional_id for all
// admin roles; membership_id is accepted here but enforced SUPER_ADMIN-only
// in the service. status/password_hash are never accepted (stripped).
const memberUpdateBody = z.object({
  name: z.string().min(2).max(120).trim().optional(),
  phone: z.string().min(6).max(20).nullable().optional(),
  address: z.string().max(500).nullable().optional(),
  department: z.string().max(120).nullable().optional(),
  profile: z.record(z.any()).optional(),
  email: z.string().trim().email().max(160).optional(),
  institutional_id: z.string().trim().min(1).max(80).optional(),
  membership_id: z.string().trim().max(20).optional(),
});
const auditQuery = z.object({
  entity: z.string().max(60).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
const emailLogQuery = pagination.extend({
  status: z.enum(['QUEUED', 'SENT', 'FAILED']).optional(),
});

module.exports = {
  adminRegistrationListQuery,
  adminMemberListQuery,
  adminEventListQuery,
  reviewBody,
  memberStatusBody,
  memberUpdateBody,
  auditQuery,
  emailLogQuery,
};
