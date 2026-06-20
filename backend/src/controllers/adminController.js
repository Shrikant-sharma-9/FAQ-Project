'use strict';

const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const { validationResult } = require('express-validator');

const prisma = require('../config/prisma');
const { getEmbedding } = require('../ai/embeddings');
const { generateDraft } = require('../ai/drafting');
const { runClusteringJob } = require('../services/clusteringService');
const { scrapeFAQ } = require('../services/scraperService');
const { logger } = require('../utils/logger');

// ─── POST /api/admin/login ─────────────────────────────────────────────────
/**
 * Public endpoint — exchanges ADMIN_SECRET for a signed JWT.
 * The returned token is valid for 8 hours.
 */
async function adminLogin(req, res) {
  const { secret } = req.body;

  if (!secret) {
    return res.status(400).json({ detail: 'secret is required' });
  }

  const adminSecret = process.env.ADMIN_SECRET || 'dev-secret-token';

  if (secret !== adminSecret) {
    return res.status(403).json({ detail: 'Invalid credentials' });
  }

  const jwtSecret = process.env.JWT_SECRET || 'smart-faq-jwt-secret-change-in-production';

  const token = jwt.sign(
    { username: 'admin', role: 'admin' },
    jwtSecret,
    { expiresIn: '8h' }
  );

  logger.info('Admin login: JWT issued');

  return res.json({
    token,
    expires_in: '8h',
    token_type: 'Bearer',
  });
}

// ─── GET /api/admin/queue ──────────────────────────────────────────────────
/**
 * Lists all pending review items (promoted or active clusters),
 * sorted by occurrence_count desc, then promoted_at desc.
 * Exact port of Python get_admin_queue().
 */
async function getAdminQueue(req, res) {
  const clusters = await prisma.questionCluster.findMany({
    where: {
      status: { in: ['promoted', 'active'] },
    },
    orderBy: [
      { occurrenceCount: 'desc' },
      { promotedAt: 'desc' },
    ],
  });

  const results = clusters.map((c) => ({
    id: c.id,
    canonical_question: c.canonicalQuestion,
    occurrence_count: c.occurrenceCount,
    status: c.status,
    promoted_at: c.promotedAt,
    created_at: c.createdAt,
  }));

  res.json(results);
}

// ─── GET /api/admin/queue/:id ──────────────────────────────────────────────
/**
 * Returns the details of a single cluster including all user question variants.
 * Exact port of Python get_cluster_detail().
 */
async function getClusterDetail(req, res) {
  const cluster = await prisma.questionCluster.findUnique({
    where: { id: req.params.id },
  });
  if (!cluster) {
    return res.status(404).json({ detail: 'Question Cluster not found' });
  }

  const variants = await prisma.userQuestion.findMany({
    where: { clusterId: cluster.id },
    orderBy: { createdAt: 'desc' },
  });

  const variantsList = variants.map((v) => ({
    id: v.id,
    question_text: v.questionText,
    session_id: v.sessionId,
    email: v.email,
    similarity_score: v.similarityScore,
    created_at: v.createdAt,
  }));

  res.json({
    id: cluster.id,
    canonical_question: cluster.canonicalQuestion,
    occurrence_count: cluster.occurrenceCount,
    status: cluster.status,
    promoted_at: cluster.promotedAt,
    created_at: cluster.createdAt,
    variants: variantsList,
  });
}

// ─── POST /api/admin/queue/:id/draft ──────────────────────────────────────
/**
 * Generates an AI-suggested answer draft using OpenAI GPT-4o (or fallback).
 * Exact port of Python generate_ai_draft().
 */
async function generateAIDraft(req, res) {
  const cluster = await prisma.questionCluster.findUnique({
    where: { id: req.params.id },
  });
  if (!cluster) {
    return res.status(404).json({ detail: 'Question Cluster not found' });
  }

  const variants = await prisma.userQuestion.findMany({
    where: { clusterId: cluster.id },
  });
  const variantsText = variants.map((v) => `- ${v.questionText}`).join('\n');

  const result = await generateDraft(cluster.canonicalQuestion, variantsText);
  res.json(result);
}

// ─── POST /api/admin/queue/:id/approve ────────────────────────────────────
/**
 * Approves a cluster: creates FAQEntry, resolves questions, writes audit log,
 * and simulates Path C HTML email write-back.
 * Exact port of Python approve_faq_entry().
 */
async function approveFAQEntry(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({ detail: errors.array()[0].msg });
  }

  const cluster = await prisma.questionCluster.findUnique({
    where: { id: req.params.id },
  });
  if (!cluster) {
    return res.status(404).json({ detail: 'Question Cluster not found' });
  }

  const {
    canonical_question,
    answer_text,
    section_id,
    section_title,
    admin_username = 'admin',
  } = req.body;

  // 1. Generate embedding for the approved canonical question
  const qEmb = await getEmbedding(canonical_question);

  // 2. Create a new FAQEntry
  const newFaq = await prisma.faqEntry.create({
    data: {
      questionId: null,
      sectionId: section_id,
      sectionTitle: section_title,
      questionText: canonical_question,
      answerText: answer_text,
      embedding: qEmb,
      source: 'admin_approved',
      approvedBy: admin_username,
      publishedAt: new Date(),
    },
  });

  // 3. Update cluster status to published
  await prisma.questionCluster.update({
    where: { id: cluster.id },
    data: { status: 'published' },
  });

  // 4. Resolve all user questions associated with this cluster
  await prisma.userQuestion.updateMany({
    where: { clusterId: cluster.id },
    data: { status: 'resolved' },
  });

  // 5. Generate Path C Write-Back HTML email (to logs file)
  const now = new Date().toUTCString();
  const emailHtml = `<!DOCTYPE html>
<html>
<head>
<style>
  body { font-family: sans-serif; line-height: 1.5; color: #333; }
  .container { padding: 20px; border: 1px solid #ddd; border-radius: 8px; max-width: 600px; }
  .header { font-weight: bold; font-size: 16px; color: #1e3a8a; border-bottom: 2px solid #3b82f6; padding-bottom: 8px; }
  .section { margin-top: 15px; font-weight: bold; color: #4b5563; }
  .question { font-size: 15px; font-weight: bold; margin-top: 10px; color: #111827; }
  .answer { background: #f9fafb; padding: 12px; border-left: 4px solid #3b82f6; margin-top: 5px; font-style: italic; }
  .footer { margin-top: 20px; font-size: 11px; color: #6b7280; border-top: 1px solid #eee; padding-top: 8px; }
</style>
</head>
<body>
<div class='container'>
  <div class='header'>FAQ WRITE-BACK ACTION (Approved Entry)</div>
  <div class='section'>Section: ${section_title} (${section_id})</div>
  <div class='question'>Q: ${canonical_question}</div>
  <div class='answer'>${answer_text}</div>
  <div class='footer'>Smart FAQ Platform write-back fallback. Actioned by Admin '${admin_username}' on ${now}</div>
</div>
</body>
</html>`;

  try {
    const logsDir = path.join(__dirname, '../../logs');
    fs.mkdirSync(logsDir, { recursive: true });
    const logFile = path.join(logsDir, 'approved_email_notifications.log');
    fs.appendFileSync(
      logFile,
      `\n--- APPROVED WRITE-BACK EMAIL ON ${new Date().toISOString()} ---\n${emailHtml}\n--------------------------------------------------------------\n`,
      'utf8'
    );
    logger.info('Path C Writeback executed: notification email written to logs/approved_email_notifications.log');
  } catch (err) {
    logger.warn(`Could not write email notification log: ${err.message}`);
  }

  // 6. Write audit log
  await prisma.adminAuditLog.create({
    data: {
      action: 'approve_entry',
      targetId: newFaq.id,
      adminUsername: admin_username,
      details: {
        cluster_id: cluster.id,
        canonical_question,
        answer_text,
        section_id,
        section_title,
        occurrence_count: cluster.occurrenceCount,
        write_back_simulated: 'Email notification saved to logs',
      },
    },
  });

  res.json({
    status: 'success',
    faq_entry_id: newFaq.id,
    message: 'FAQ entry approved and published locally. Email write-back queued to logs.',
  });
}

// ─── POST /api/admin/queue/:id/reject ─────────────────────────────────────
/**
 * Rejects a cluster, moves linked questions to 'resolved', writes audit log.
 * Exact port of Python reject_cluster().
 */
async function rejectCluster(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({ detail: errors.array()[0].msg });
  }

  const cluster = await prisma.questionCluster.findUnique({
    where: { id: req.params.id },
  });
  if (!cluster) {
    return res.status(404).json({ detail: 'Question Cluster not found' });
  }

  const adminUsername = req.body.admin_username || 'admin';

  await prisma.questionCluster.update({
    where: { id: cluster.id },
    data: { status: 'rejected' },
  });

  await prisma.userQuestion.updateMany({
    where: { clusterId: cluster.id },
    data: { status: 'resolved' },
  });

  await prisma.adminAuditLog.create({
    data: {
      action: 'reject_cluster',
      targetId: cluster.id,
      adminUsername,
      details: {
        cluster_id: cluster.id,
        canonical_question: cluster.canonicalQuestion,
        occurrence_count: cluster.occurrenceCount,
      },
    },
  });

  res.json({
    status: 'success',
    message: `Cluster '${cluster.id}' rejected successfully.`,
  });
}

// ─── GET /api/admin/analytics ─────────────────────────────────────────────
/**
 * Computes dashboard analytics: total counts, hit rates, section distribution,
 * top gap topics, and question counts.
 * Exact port of Python get_analytics().
 */
async function getAnalytics(req, res) {
  const [
    totalFaqs,
    totalQuestions,
    partialMatches,
    noMatches,
    pendingQueueCount,
    topGaps,
    sectionCounts,
  ] = await Promise.all([
    prisma.faqEntry.count(),
    prisma.userQuestion.count(),
    prisma.userQuestion.count({ where: { similarityScore: { gte: 0.6 } } }),
    prisma.userQuestion.count({ where: { similarityScore: { lt: 0.6 } } }),
    prisma.questionCluster.count({ where: { status: { in: ['promoted', 'active'] } } }),
    prisma.questionCluster.findMany({
      where: { status: 'promoted' },
      orderBy: { occurrenceCount: 'desc' },
      take: 5,
    }),
    prisma.faqEntry.groupBy({
      by: ['sectionTitle'],
      _count: {
        sectionTitle: true,
      },
    }),
  ]);

  // Approximate hit rate (mirrors Python logic)
  let hitRate = 78.5;
  if (totalQuestions > 0) {
    hitRate = Math.round((100.0 - (noMatches / (totalQuestions + 50.0)) * 100.0) * 10) / 10;
    hitRate = Math.max(30.0, Math.min(100.0, hitRate));
  }

  const gapTopics = topGaps.map((g) => ({
    topic: g.canonicalQuestion,
    count: g.occurrenceCount,
  }));

  const sectionDistribution = sectionCounts.map((r) => ({
    section: r.sectionTitle || 'General',
    count: r._count.sectionTitle,
  }));

  res.json({
    stats: {
      total_faqs: totalFaqs,
      total_questions_logged: totalQuestions,
      hit_rate: hitRate,
      pending_reviews: pendingQueueCount,
      questions_today: totalQuestions, // simplified, mirrors Python
    },
    gap_topics: gapTopics,
    section_distribution: sectionDistribution,
  });
}

// ─── GET /api/admin/logs ──────────────────────────────────────────────────
/**
 * Returns the latest 50 admin audit log entries.
 * Exact port of Python get_audit_logs().
 */
async function getAuditLogs(req, res) {
  const logs = await prisma.adminAuditLog.findMany({
    orderBy: { createdAt: 'desc' },
    take: 50,
  });

  const results = logs.map((log) => ({
    id: log.id,
    action: log.action,
    target_id: log.targetId,
    admin_username: log.adminUsername,
    details: log.details || {},
    created_at: log.createdAt,
  }));

  res.json(results);
}

// ─── POST /api/admin/sync ─────────────────────────────────────────────────
/**
 * Manually triggers the samagama.in FAQ scraper.
 * Exact port of Python trigger_sync().
 */
async function triggerSync(req, res) {
  const success = await scrapeFAQ();
  if (!success) {
    const err = new Error('FAQ Scraping and synchronization failed.');
    err.statusCode = 500;
    throw err;
  }

  await prisma.adminAuditLog.create({
    data: {
      action: 'sync_faq',
      targetId: null,
      adminUsername: 'admin',
      details: { status: 'success', timestamp: new Date().toISOString() },
    },
  });

  res.json({ status: 'success', message: 'Scraper executed successfully. Database synced.' });
}

// ─── POST /api/admin/cluster ──────────────────────────────────────────────
/**
 * Manually triggers the leader clustering job.
 * Exact port of Python trigger_clustering().
 */
async function triggerClustering(req, res) {
  const { promoted, total } = await runClusteringJob();

  await prisma.adminAuditLog.create({
    data: {
      action: 'run_clustering',
      targetId: null,
      adminUsername: 'admin',
      details: { promoted_count: promoted, total_clustered: total },
    },
  });

  res.json({
    status: 'success',
    message: `Clustering job completed: grouped ${total} questions, promoted ${promoted} clusters.`,
  });
}

module.exports = {
  adminLogin,
  getAdminQueue,
  getClusterDetail,
  generateAIDraft,
  approveFAQEntry,
  rejectCluster,
  getAnalytics,
  getAuditLogs,
  triggerSync,
  triggerClustering,
};
