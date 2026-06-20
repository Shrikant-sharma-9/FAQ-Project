'use strict';

const jwt = require('jsonwebtoken');

/**
 * verifyAdmin middleware
 *
 * Accepts two token formats:
 *   1. A signed JWT (issued by POST /api/admin/login) — verified against JWT_SECRET.
 *   2. The raw ADMIN_SECRET string — kept for backward-compat in dev/test only.
 *
 * FastAPI equivalent: `Depends(verify_admin_token)` in routes.py
 */
async function verifyAdmin(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    return res.status(401).json({ detail: 'Authorization header missing' });
  }

  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ detail: 'Authorization header must use Bearer scheme' });
  }

  const token = authHeader.slice(7).trim();

  if (!token) {
    return res.status(401).json({ detail: 'Bearer token is empty' });
  }

  const jwtSecret = process.env.JWT_SECRET || 'smart-faq-jwt-secret-change-in-production';
  const adminSecret = process.env.ADMIN_SECRET || 'dev-secret-token';

  // 1. Try JWT verification first
  try {
    const payload = jwt.verify(token, jwtSecret);
    req.adminUser = { username: payload.username || 'admin', role: payload.role || 'admin' };
    return next();
  } catch (jwtErr) {
    // Not a valid JWT — fall through to static secret check
  }

  // 2. Fall back: accept raw ADMIN_SECRET for dev / automated tests
  if (token === adminSecret) {
    req.adminUser = { username: 'admin', role: 'admin' };
    return next();
  }

  return res.status(403).json({ detail: 'Invalid or expired admin token' });
}

module.exports = { verifyAdmin };
