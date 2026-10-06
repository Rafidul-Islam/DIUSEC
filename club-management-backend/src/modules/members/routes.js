'use strict';

const express = require('express');
const validate = require('../../middleware/validate');
const { requireMemberAuth } = require('../../middleware/auth');
const v = require('./validation');
const c = require('./controller');

const router = express.Router();

router.get('/me', requireMemberAuth, c.me);
router.patch('/me', requireMemberAuth, validate(v.memberSelfUpdateSchema), c.updateMe);

module.exports = router;
