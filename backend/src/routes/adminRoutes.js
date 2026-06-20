'use strict';

const { Router } = require('express');
const { asyncHandler } = require('../middlewares/errorHandler');
const { verifyAdmin } = require('../middlewares/authMiddleware');
const { validateFAQApproval, validateFAQReject } = require('../middlewares/validators');
const {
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
} = require('../controllers/adminController');

const router = Router();

// ─── Public ───────────────────────────────────────────────────────────────────
// POST /api/admin/login — exchange ADMIN_SECRET for a signed JWT
router.post('/login', asyncHandler(adminLogin));

// ─── Protected (requires valid JWT or ADMIN_SECRET bearer) ───────────────────
router.use(verifyAdmin);

// GET  /api/admin/queue          — promoted + active clusters
router.get('/queue', asyncHandler(getAdminQueue));

// GET  /api/admin/queue/:id      — cluster detail with question variants
router.get('/queue/:id', asyncHandler(getClusterDetail));

// POST /api/admin/queue/:id/draft    — AI-generated answer draft
router.post('/queue/:id/draft', asyncHandler(generateAIDraft));

// POST /api/admin/queue/:id/approve  — approve cluster → create FAQEntry
router.post('/queue/:id/approve', validateFAQApproval, asyncHandler(approveFAQEntry));

// POST /api/admin/queue/:id/reject   — reject cluster
router.post('/queue/:id/reject', validateFAQReject, asyncHandler(rejectCluster));

// GET  /api/admin/analytics      — dashboard statistics
router.get('/analytics', asyncHandler(getAnalytics));

// GET  /api/admin/logs           — latest 50 audit log entries
router.get('/logs', asyncHandler(getAuditLogs));

// POST /api/admin/sync           — manually trigger scraper
router.post('/sync', asyncHandler(triggerSync));

// POST /api/admin/cluster        — manually trigger clustering job
router.post('/cluster', asyncHandler(triggerClustering));

module.exports = router;
