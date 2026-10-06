'use strict';

const express = require('express');
const validate = require('../../middleware/validate');
const { authLimiter } = require('../../middleware/rateLimit');
const { requireAdminAuth, requireMemberAuth } = require('../../middleware/auth');
const v = require('./validation');
const c = require('./controller');

const router = express.Router();

router.post('/admin/login', authLimiter, validate(v.adminLoginSchema), c.adminLogin);
router.post('/admin/refresh', authLimiter, validate(v.refreshSchema), c.adminRefresh);
router.get('/admin/me', requireAdminAuth, c.meAdmin);

router.post('/member/login', authLimiter, validate(v.memberLoginSchema), c.memberLogin);
router.post('/member/refresh', authLimiter, validate(v.refreshSchema), c.memberRefresh);
router.post('/member/set-password', authLimiter, validate(v.memberSetPasswordSchema), c.memberSetPassword);
router.post('/member/change-password', requireMemberAuth, validate(v.memberChangePasswordSchema), c.memberChangePassword);

module.exports = router;
