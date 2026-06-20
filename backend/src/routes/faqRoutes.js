'use strict';

const { Router } = require('express');
const { asyncHandler } = require('../middlewares/errorHandler');
const { getFAQGrouped, searchFAQ, getFAQById } = require('../controllers/faqController');

const router = Router();

// GET /api/faq — list all FAQ entries grouped by section
router.get('/', asyncHandler(getFAQGrouped));

// GET /api/faq/search?q=... — semantic search (must be registered before /:id)
router.get('/search', asyncHandler(searchFAQ));

// GET /api/faq/:id — single FAQ entry by Mongo ObjectId
router.get('/:id', asyncHandler(getFAQById));

module.exports = router;
