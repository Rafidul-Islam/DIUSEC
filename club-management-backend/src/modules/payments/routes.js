'use strict';

const express = require('express');
const validate = require('../../middleware/validate');
const { registrationLimiter } = require('../../middleware/rateLimit');
const v = require('./validation');
const c = require('./controller');

const router = express.Router();

// Public payment surface. Amounts are never accepted from clients —
// the fee comes from MEMBERSHIP_FEE_BDT on the server.
router.get('/config', c.config);
router.post('/bkash/create', registrationLimiter, validate(v.initiateSchema), c.initiate);
router.get('/bkash/callback', validate(v.callbackQuerySchema, 'query'), c.callback);
// Local bKash simulator (only serves when BKASH_MOCK=true).
router.get('/mock/bkash/checkout', c.mockCheckout);
// SSLCommerz posts form bodies (success/fail/cancel/ipn).
router.post('/sslcommerz/create', registrationLimiter, validate(v.initiateSchema), c.sslcInitiate);
router.post('/sslcommerz/success', validate(v.sslcCallbackSchema), c.sslcSuccess);
router.post('/sslcommerz/fail', validate(v.sslcCallbackSchema), c.sslcFail);
router.post('/sslcommerz/cancel', validate(v.sslcCallbackSchema), c.sslcCancel);
router.post('/sslcommerz/ipn', validate(v.sslcCallbackSchema), c.sslcIpn);
router.get('/:id/status', c.getStatus);

module.exports = router;
