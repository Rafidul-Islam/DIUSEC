'use strict';

const express = require('express');
const validate = require('../../middleware/validate');
const { registrationLimiter } = require('../../middleware/rateLimit');
const v = require('./validation');
const c = require('./controller');

const router = express.Router();

router.post('/', registrationLimiter, validate(v.registrationCreateSchema), c.create);
router.get('/:id/status', c.getStatus);

module.exports = router;
