'use strict';

const express = require('express');
const validate = require('../../middleware/validate');
const { requireAdminAuth } = require('../../middleware/auth');
const requireRole = require('../../middleware/requireRole');
const eventValidation = require('../events/validation');
const paymentValidation = require('../payments/validation');
const v = require('./validation');
const c = require('./controller');

const router = express.Router();

// All admin routes: authenticated admin + role check. Ordinary members can never reach these.
router.use(requireAdminAuth);
router.use(requireRole('SUPER_ADMIN', 'ADMIN', 'MODERATOR'));

router.get('/dashboard/stats', c.stats);

router.get('/registrations', validate(v.adminRegistrationListQuery, 'query'), c.listRegistrations);
router.get('/registrations/:id', c.getRegistration);
router.patch('/registrations/:id/approve', validate(v.reviewBody), c.approveRegistration);
router.patch('/registrations/:id/reject', validate(v.reviewBody), c.rejectRegistration);

router.get('/members', validate(v.adminMemberListQuery, 'query'), c.listMembers);
router.get('/members/:id', c.getMember);
router.patch('/members/:id', validate(v.memberUpdateBody), c.updateMember);
router.delete('/members/:id', requireRole('SUPER_ADMIN'), c.deleteMember);
router.patch('/members/:id/status', validate(v.memberStatusBody), c.updateMemberStatus);

router.get('/events', validate(v.adminEventListQuery, 'query'), c.listEvents);
router.post('/events', validate(eventValidation.eventCreateSchema), c.createEvent);
router.patch('/events/:id', validate(eventValidation.eventUpdateSchema), c.updateEvent);
router.delete('/events/:id', c.deleteEvent);

router.get('/email-logs', validate(v.emailLogQuery, 'query'), c.listEmails);
router.post('/email-logs/:id/retry', c.retryEmail);

router.get('/payments', validate(paymentValidation.adminPaymentListQuery, 'query'), c.listPayments);
router.post('/payments/verify', validate(paymentValidation.verifyTrxSchema), c.verifyPayment);

router.get('/audit-logs', validate(v.auditQuery, 'query'), c.listAudit);

module.exports = router;
