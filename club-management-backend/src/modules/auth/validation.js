'use strict';

const { z } = require('zod');

const adminLoginSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(8).max(128),
});

const memberLoginSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(8).max(128),
});

// First-time password setup: member has no password yet; prove ownership via
// email + institutionalId (matches approved member row).
const memberSetPasswordSchema = z.object({
  email: z.string().email().max(160),
  institutionalId: z.string().min(1).max(80),
  newPassword: z.string().min(8).max(128),
});

const memberChangePasswordSchema = z.object({
  oldPassword: z.string().min(8).max(128),
  newPassword: z.string().min(8).max(128),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(10),
});

module.exports = {
  adminLoginSchema,
  memberLoginSchema,
  memberSetPasswordSchema,
  memberChangePasswordSchema,
  refreshSchema,
};
