'use strict';

const { validationResult } = require('express-validator');
const prisma = require('../config/prisma');
const { getEmbedding } = require('../ai/embeddings');
const { getSimilarFAQEntries } = require('../services/similarityService');

/**
 * POST /api/questions
 * Submits a user question, runs similarity matching, and either:
 *   - Returns an exact match immediately (score >= SIMILARITY_MATCH_THRESHOLD)
 *   - Returns a partial match and logs the question (score >= 0.60)
 *   - Logs the question for clustering (score < 0.60)
 *
 * Exact port of Python submit_question() in routes.py.
 */
async function submitQuestion(req, res) {
  // Express-validator result check
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({ detail: errors.array()[0].msg });
  }

  const qText = (req.body.question_text || '').trim();
  if (!qText) {
    return res.status(400).json({ detail: 'Question text cannot be empty' });
  }

  const matchThreshold = parseFloat(
    process.env.SIMILARITY_MATCH_THRESHOLD || '0.82'
  );
  const partialThreshold = 0.6;

  // Generate embedding for the submitted question
  const embedding = await getEmbedding(qText);

  // Find the top 5 semantically similar FAQ entries
  const matches = await getSimilarFAQEntries(embedding, 5);

  const topEntry = matches.length > 0 ? matches[0].entry : null;
  const topScore = matches.length > 0 ? matches[0].score : 0;

  // ── 1. Exact / High match: return answer, do NOT log ──────────────────────
  if (topScore >= matchThreshold) {
    return res.json({
      status: 'match',
      match_type: 'exact',
      faq_entry: {
        id: topEntry.id,
        question_id: topEntry.questionId,
        section_title: topEntry.sectionTitle,
        question_text: topEntry.questionText,
        answer_text: topEntry.answerText,
      },
      similarity_score: topScore,
    });
  }

  // ── 2. Partial match (0.60 – 0.82): show match AND log ───────────────────
  if (topScore >= partialThreshold) {
    const userQ = await prisma.userQuestion.create({
      data: {
        questionText: qText,
        embedding,
        sessionId: req.body.session_id || null,
        email: req.body.email || null,
        matchedFaqId: topEntry ? topEntry.id : null,
        similarityScore: topScore,
        status: 'pending_cluster',
      },
    });

    return res.json({
      status: 'possible_match',
      match_type: 'partial',
      faq_entry: {
        id: topEntry.id,
        question_id: topEntry.questionId,
        section_title: topEntry.sectionTitle,
        question_text: topEntry.questionText,
        answer_text: topEntry.answerText,
      },
      similarity_score: topScore,
      question_id: userQ.id,
      message:
        'We found a possible match, but we have also logged your question for admin review.',
    });
  }

  // ── 3. No match (< 0.60): log question for clustering ────────────────────
  const userQ = await prisma.userQuestion.create({
    data: {
      questionText: qText,
      embedding,
      sessionId: req.body.session_id || null,
      email: req.body.email || null,
      matchedFaqId: null,
      similarityScore: topScore,
      status: 'pending_cluster',
    },
  });

  return res.json({
    status: 'logged',
    match_type: 'none',
    question_id: userQ.id,
    message:
      'Thank you - your question has been logged. If enough people ask this, we will add it to the FAQ.',
  });
}

module.exports = { submitQuestion };
