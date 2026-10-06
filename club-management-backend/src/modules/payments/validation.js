'use strict';

const { z } = require('zod');

const initiateSchema = z.object({
  // Pay flow starts AFTER registration submit, so every payment is linked.
  registrationId: z.string().uuid(),
});

const callbackQuerySchema = z.object({
  paymentID: z.string().min(1).optional(),
  status: z.string().optional(),
});

const adminPaymentListQuery = z.object({
  status: z.enum(['INITIATED', 'COMPLETED', 'FAILED', 'CANCELLED', 'EXPIRED']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const verifyTrxSchema = z.object({
  trxId: z.string().min(3).max(40),
});

module.exports = { initiateSchema, callbackQuerySchema, adminPaymentListQuery, verifyTrxSchema };
