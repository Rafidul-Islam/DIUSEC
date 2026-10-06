'use strict';

const { z } = require('zod');

// Public registration form allowlist — ONLY these keys are accepted.
// membershipId, member id, status, roles, timestamps and any admin-only
// fields are NOT in this schema, so validate() strips them (zod default)
// and service.create() hardcodes status=PENDING / member_id=NULL.
// Backend never trusts frontend for those values.
const phoneSchema = z
  .string()
  .trim()
  .min(6, 'Phone must be at least 6 characters')
  .max(20, 'Phone must be at most 20 characters')
  .regex(/^[+\d][\d\s\-()]*$/, 'Invalid phone format')
  .optional()
  .nullable();

const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v === '' ? null : v));

const registrationCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  phone: phoneSchema,
  address: optionalText(500),
  department: optionalText(120),
  institutionalId: z.string().trim().min(1).max(80),
  profile: z.record(z.any()).optional().default({}),
});

const registrationReviewSchema = z.object({
  note: z.string().max(1000).optional().nullable(),
});

const registrationStatusQuerySchema = z.object({
  email: z.string().email(),
});

module.exports = { registrationCreateSchema, registrationReviewSchema, registrationStatusQuerySchema };
