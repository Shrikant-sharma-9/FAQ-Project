'use strict';

const { Router } = require('express');
const { asyncHandler } = require('../middlewares/errorHandler');
const { submitQuestion } = require('../controllers/questionController');
const { validateQuestionSubmit } = require('../middlewares/validators');

const router = Router();

// POST /api/questions — submit a user question
router.post('/', validateQuestionSubmit, asyncHandler(submitQuestion));

module.exports = router;
