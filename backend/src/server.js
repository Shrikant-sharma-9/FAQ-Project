'use strict';

require('dotenv').config();

const express = require('express');
const cors = require('cors');
const morgan = require('morgan');

const prisma = require('./config/prisma');
const { logger } = require('./utils/logger');
const { notFoundHandler, errorHandler } = require('./middlewares/errorHandler');

// Route modules
const faqRoutes = require('./routes/faqRoutes');
const questionRoutes = require('./routes/questionRoutes');
const adminRoutes = require('./routes/adminRoutes');

// Background scheduler
const { startScheduler } = require('./jobs/scheduler');

const app = express();

// ─── Middleware ───────────────────────────────────────────────────────────────
app.use(cors({ origin: '*', methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'] }));
app.use(express.json({ limit: '1mb' }));
app.use(
  morgan('combined', {
    stream: { write: (msg) => logger.info(msg.trim()) },
  })
);

// ─── Routes ──────────────────────────────────────────────────────────────────
app.get('/', (req, res) => {
  res.json({
    status: 'online',
    service: 'Smart FAQ Platform API',
    docs_url: '/api',
  });
});

app.use('/api/faq', faqRoutes);
app.use('/api/questions', questionRoutes);
app.use('/api/admin', adminRoutes);

// ─── Error handling ───────────────────────────────────────────────────────────
app.use(notFoundHandler);
app.use(errorHandler);

// ─── Startup ──────────────────────────────────────────────────────────────────
const PORT = parseInt(process.env.PORT || '8000', 10);

async function start() {
  try {
    await prisma.$connect();
    logger.info('Database connected successfully via Prisma Client');
  } catch (error) {
    logger.error(`Database connection failed: ${error.message}`);
    process.exit(1);
  }

  app.listen(PORT, () => {
    logger.info(`Smart FAQ Platform server running on port ${PORT}`);
  });

  // Start background cron jobs after DB is ready
  startScheduler();
}

// Only call start() when this file is executed directly (not when required by tests)
if (require.main === module) {
  start().catch((err) => {
    logger.error(`Fatal startup error: ${err.message}`);
    process.exit(1);
  });
}

module.exports = app; // exported for supertest in unit tests
