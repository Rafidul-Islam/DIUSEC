'use strict';

const express = require('express');
const validate = require('../../middleware/validate');
const v = require('./validation');
const c = require('./controller');

const router = express.Router();

// Public notice board — no auth, PUBLISHED only (enforced in service).
router.get('/', validate(v.publicListQuerySchema, 'query'), c.publicList);
router.get('/:id', c.publicGet);

module.exports = router;
