'use strict';

const prisma = require('../config/prisma');
const { getEmbedding } = require('../ai/embeddings');
const { getSimilarFAQEntries } = require('../services/similarityService');

/**
 * GET /api/faq — Lists all FAQ entries grouped by section.
 */
async function getFAQGrouped(req, res) {
  const entries = await prisma.faqEntry.findMany({
    orderBy: [
      { sectionId: 'asc' },
      { questionId: 'asc' },
    ],
  });

  const sections = {};
  for (const entry of entries) {
    const secId = entry.sectionId || 's-general';
    const secTitle = entry.sectionTitle || 'General Information';

    if (!sections[secId]) {
      sections[secId] = {
        section_id: secId,
        section_title: secTitle,
        entries: [],
      };
    }

    sections[secId].entries.push({
      id: entry.id,
      question_id: entry.questionId,
      question_text: entry.questionText,
      answer_text: entry.answerText,
      source: entry.source,
      published_at: entry.publishedAt,
    });
  }

  res.json(Object.values(sections));
}

/**
 * GET /api/faq/search?q= — Semantic vector search against FAQ entries.
 */
async function searchFAQ(req, res) {
  const q = (req.query.q || '').trim();
  if (!q) return res.json([]);

  const queryEmbedding = await getEmbedding(q);
  const matches = await getSimilarFAQEntries(queryEmbedding, 5);

  const results = matches.map(({ entry, score }) => ({
    id: entry.id,
    question_id: entry.questionId,
    section_id: entry.sectionId,
    section_title: entry.sectionTitle,
    question_text: entry.questionText,
    answer_text: entry.answerText,
    similarity_score: score,
  }));

  res.json(results);
}

/**
 * GET /api/faq/:id — Gets a single FAQ entry by ID.
 */
async function getFAQById(req, res) {
  const entry = await prisma.faqEntry.findUnique({
    where: { id: req.params.id },
  });
  if (!entry) {
    return res.status(404).json({ detail: 'FAQ Entry not found' });
  }

  res.json({
    id: entry.id,
    question_id: entry.questionId,
    section_id: entry.sectionId,
    section_title: entry.sectionTitle,
    question_text: entry.questionText,
    answer_text: entry.answerText,
    source: entry.source,
  });
}

module.exports = { getFAQGrouped, searchFAQ, getFAQById };
