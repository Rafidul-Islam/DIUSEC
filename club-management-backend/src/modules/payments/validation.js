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

// SSLCommerz posts form bodies (strings). tran_id identifies our payment row;
// val_id is required to verify success/ipn via the validation API.
const sslcCallbackSchema = z.object({
  tran_id: z.string().min(1).max(100).optional(),
  tranId: z.string().min(1).max(100).optional(),
  val_id: z.string().min(1).max(100).optional(),
  valId: z.string().min(1).max(100).optional(),
  status: z.string().max(30).optional(),
  amount: z.string().max(20).optional(),
  currency: z.string().max(10).optional(),
  bank_tran_id: z.string().max(100).optional(),
  card_type: z.string().max(100).optional(),
});

module.exports = { initiateSchema, callbackQuerySchema, adminPaymentListQuery, verifyTrxSchema, sslcCallbackSchema };
