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
router.get('/:id/status', c.getStatus);

module.exports = router;
