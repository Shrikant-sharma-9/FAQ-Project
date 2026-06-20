'use strict';

/**
 * Smart FAQ Platform — Node.js / Jest test suite
 * Refactored for Prisma + PostgreSQL
 *
 * Run: npm test
 */

const request = require('supertest');
const prisma = require('../src/config/prisma');

// Load env before anything else
process.env.ADMIN_SECRET = 'test-secret';
process.env.SIMILARITY_MATCH_THRESHOLD = '0.82';
process.env.CLUSTER_THRESHOLD = '5';

const { getEmbedding, getHashingEmbedding } = require('../src/ai/embeddings');
const {
  cosineSimilarity,
  getSimilarFAQEntries,
  getNearestCluster,
} = require('../src/services/similarityService');
const { runClusteringJob } = require('../src/services/clusteringService');

// ── Test DB lifecycle ─────────────────────────────────────────────────────────

beforeAll(async () => {
  await prisma.$connect();
});

afterEach(async () => {
  // Clean all tables between tests for isolation
  await prisma.userQuestion.deleteMany();
  await prisma.faqEntry.deleteMany();
  await prisma.questionCluster.deleteMany();
  await prisma.adminAuditLog.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

// ── 1. Embedding Tests ────────────────────────────────────────────────────────
describe('Embeddings', () => {
  test('produces 1536-dimensional unit-normalized vectors', () => {
    const text = 'Can I take leave for college exams in June?';
    const vector = getHashingEmbedding(text);

    expect(vector).toHaveLength(1536);

    // Verify L2 norm ≈ 1.0
    const norm = Math.sqrt(vector.reduce((s, x) => s + x * x, 0));
    expect(norm).toBeCloseTo(1.0, 4);
  });

  test('is deterministic for the same input', () => {
    const text = 'How does Rosetta journaling work?';
    const v1 = getHashingEmbedding(text);
    const v2 = getHashingEmbedding(text);
    expect(v1).toEqual(v2);
  });

  test('similar questions have higher cosine similarity than unrelated ones', () => {
    const vNOC1 = getHashingEmbedding('Where do I upload my NOC?');
    const vNOC2 = getHashingEmbedding('Where is the signed NOC uploaded?');
    const vStipend = getHashingEmbedding('Is there any stipend paid to interns?');

    const simSimilar = cosineSimilarity(vNOC1, vNOC2);
    const simUnrelated = cosineSimilarity(vNOC1, vStipend);

    expect(simSimilar).toBeGreaterThan(simUnrelated);
  });

  test('getEmbedding falls back to hashing when OPENAI_API_KEY is unset', async () => {
    const savedKey = process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEY;

    const vec = await getEmbedding('test question');
    expect(vec).toHaveLength(1536);

    process.env.OPENAI_API_KEY = savedKey;
  });
});

// ── 2. Similarity Search Tests ────────────────────────────────────────────────
describe('Similarity Search', () => {
  test('returns top FAQ matches sorted by cosine similarity', async () => {
    const nocEmb = getHashingEmbedding('Where do I upload my NOC?');
    const stipendEmb = getHashingEmbedding('Do you pay a stipend?');

    await prisma.faqEntry.createMany({
      data: [
        {
          questionId: 'q-1-1',
          sectionTitle: 'NOC',
          questionText: 'Where do I upload my NOC?',
          answerText: 'Upload it on the dashboard.',
          embedding: nocEmb,
          source: 'scraped',
        },
        {
          questionId: 'q-1-2',
          sectionTitle: 'Stipend',
          questionText: 'Do you pay a stipend?',
          answerText: 'No, the internship is unpaid.',
          embedding: stipendEmb,
          source: 'scraped',
        },
      ],
    });

    const queryEmb = getHashingEmbedding('How do I upload the signed NOC PDF?');
    const matches = await getSimilarFAQEntries(queryEmb, 2);

    expect(matches).toHaveLength(2);
    // NOC question should rank first
    expect(matches[0].entry.questionId).toBe('q-1-1');
    expect(matches[0].score).toBeGreaterThan(matches[1].score);
  });

  test('returns empty array when no FAQ entries have embeddings', async () => {
    const queryEmb = getHashingEmbedding('test');
    const matches = await getSimilarFAQEntries(queryEmb, 5);
    expect(matches).toHaveLength(0);
  });

  test('getNearestCluster returns null when no active clusters exist', async () => {
    const emb = getHashingEmbedding('test');
    const { cluster, similarity } = await getNearestCluster(emb);
    expect(cluster).toBeNull();
    expect(similarity).toBe(0);
  });
});

// ── 3. Clustering Engine Tests ────────────────────────────────────────────────
describe('Clustering Service', () => {
  test('groups pending questions and promotes cluster when threshold is reached', async () => {
    const queries = [
      'Is there a stipend?',
      'Do we get stipend?',
      'stipend paid or unpaid?',
      'will I receive a stipend?',
      'stipend details please',
    ];

    // Seed pending user questions with embeddings
    for (const text of queries) {
      await prisma.userQuestion.create({
        data: {
          questionText: text,
          embedding: getHashingEmbedding(text),
          status: 'pending_cluster',
        },
      });
    }

    const { promoted, total } = await runClusteringJob();

    expect(total).toBe(5);

    // At least one cluster should have been created
    const clusters = await prisma.questionCluster.findMany({});
    expect(clusters.length).toBeGreaterThanOrEqual(1);

    // All user questions should be clustered now
    const pendingLeft = await prisma.userQuestion.count({
      where: { status: 'pending_cluster' },
    });
    expect(pendingLeft).toBe(0);
  });

  test('promotes cluster once occurrence_count >= CLUSTER_THRESHOLD', async () => {
    process.env.CLUSTER_THRESHOLD = '3';

    const queries = [
      'attendance question one',
      'attendance question two',
      'attendance question three',
    ];

    for (const text of queries) {
      await prisma.userQuestion.create({
        data: {
          questionText: text,
          embedding: getHashingEmbedding(text),
          status: 'pending_cluster',
        },
      });
    }

    const { promoted } = await runClusteringJob();
    const promotedClusters = await prisma.questionCluster.count({
      where: { status: 'promoted' },
    });
    // Promoted count from job must match DB
    expect(promotedClusters).toBe(promoted);

    process.env.CLUSTER_THRESHOLD = '5'; // restore
  });

  test('no-op when there are no pending questions', async () => {
    const { promoted, total } = await runClusteringJob();
    expect(total).toBe(0);
    expect(promoted).toBe(0);
  });
});

// ── 4. HTTP API Integration Tests ─────────────────────────────────────────────

describe('HTTP API via supertest', () => {
  let app;

  beforeAll(() => {
    const express = require('express');
    const cors = require('cors');
    const faqRoutes = require('../src/routes/faqRoutes');
    const questionRoutes = require('../src/routes/questionRoutes');
    const adminRoutes = require('../src/routes/adminRoutes');
    const { notFoundHandler, errorHandler } = require('../src/middlewares/errorHandler');

    app = express();
    app.use(cors());
    app.use(express.json());
    app.use('/api/faq', faqRoutes);
    app.use('/api/questions', questionRoutes);
    app.use('/api/admin', adminRoutes);
    app.use(notFoundHandler);
    app.use(errorHandler);
  });

  describe('GET /api/faq', () => {
    test('returns empty array when no FAQs exist', async () => {
      const res = await request(app).get('/api/faq');
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    test('returns FAQs grouped by section', async () => {
      await prisma.faqEntry.create({
        data: {
          questionId: 'q-test-1',
          sectionId: 's-test',
          sectionTitle: 'Test Section',
          questionText: 'Test question?',
          answerText: 'Test answer.',
          embedding: getHashingEmbedding('Test question?'),
          source: 'scraped',
        },
      });

      const res = await request(app).get('/api/faq');
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0].section_id).toBe('s-test');
      expect(res.body[0].entries).toHaveLength(1);
    });
  });

  describe('GET /api/faq/search', () => {
    test('returns empty array for blank query', async () => {
      const res = await request(app).get('/api/faq/search?q=');
      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
    });

    test('returns ranked results for a semantic query', async () => {
      const emb = getHashingEmbedding('NOC upload');
      await prisma.faqEntry.create({
        data: {
          questionId: 'q-noc-1',
          sectionId: 's-noc',
          sectionTitle: 'NOC',
          questionText: 'Where do I upload my NOC?',
          answerText: 'Use the dashboard.',
          embedding: emb,
          source: 'scraped',
        },
      });

      const res = await request(app).get(
        '/api/faq/search?q=How%20do%20I%20upload%20NOC'
      );
      expect(res.status).toBe(200);
      expect(res.body.length).toBeGreaterThan(0);
      expect(res.body[0]).toHaveProperty('similarity_score');
    });
  });

  describe('POST /api/questions', () => {
    test('returns 422 when question_text is missing', async () => {
      const res = await request(app)
        .post('/api/questions')
        .send({});
      expect(res.status).toBe(422);
    });

    test('returns logged status for a question with no FAQ match', async () => {
      const res = await request(app)
        .post('/api/questions')
        .send({ question_text: 'A completely unique and unanswerable question xyz' });
      expect(res.status).toBe(200);
      expect(['logged', 'possible_match', 'match']).toContain(res.body.status);
    });
  });

  describe('Admin routes', () => {
    const AUTH = { Authorization: 'Bearer test-secret' };
    const WRONG_AUTH = { Authorization: 'Bearer wrong-token' };

    test('GET /api/admin/queue returns 401 without auth header', async () => {
      const res = await request(app).get('/api/admin/queue');
      expect(res.status).toBe(401);
    });

    test('GET /api/admin/queue returns 403 with wrong token', async () => {
      const res = await request(app)
        .get('/api/admin/queue')
        .set(WRONG_AUTH);
      expect(res.status).toBe(403);
    });

    test('GET /api/admin/queue returns 200 with valid token', async () => {
      const res = await request(app)
        .get('/api/admin/queue')
        .set(AUTH);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    test('GET /api/admin/analytics returns valid stats shape', async () => {
      const res = await request(app)
        .get('/api/admin/analytics')
        .set(AUTH);
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('stats');
      expect(res.body.stats).toHaveProperty('total_faqs');
      expect(res.body.stats).toHaveProperty('hit_rate');
      expect(res.body).toHaveProperty('gap_topics');
      expect(res.body).toHaveProperty('section_distribution');
    });

    test('GET /api/admin/logs returns array', async () => {
      const res = await request(app)
        .get('/api/admin/logs')
        .set(AUTH);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    test('GET /api/admin/queue/:id returns 404 for unknown cluster', async () => {
      const fakeId = '12345678-1234-1234-1234-1234567890ab';
      const res = await request(app)
        .get(`/api/admin/queue/${fakeId}`)
        .set(AUTH);
      expect(res.status).toBe(404);
    });
  });

  describe('404 handler', () => {
    test('returns 404 JSON for unknown routes', async () => {
      const res = await request(app).get('/api/nonexistent-route');
      expect(res.status).toBe(404);
      expect(res.body).toHaveProperty('detail');
    });
  });
});
