'use strict';

const express = require('express');
const authRoutes = require('../modules/auth/routes');
const registrationRoutes = require('../modules/registrations/routes');
const memberRoutes = require('../modules/members/routes');
const eventRoutes = require('../modules/events/routes');
const paymentRoutes = require('../modules/payments/routes');
const adminRoutes = require('../modules/admin/routes');

const router = express.Router();

router.use('/auth', authRoutes);
router.use('/registrations', registrationRoutes);
router.use('/members', memberRoutes);
router.use('/events', eventRoutes);
router.use('/payments', paymentRoutes);
router.use('/admin', adminRoutes);

module.exports = router;
