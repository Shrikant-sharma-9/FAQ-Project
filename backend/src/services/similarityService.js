'use strict';

const prisma = require('../config/prisma');

/**
 * Computes cosine similarity between two vectors.
 * Both vectors must be arrays of numbers with the same length.
 */
function cosineSimilarity(vecA, vecB) {
  if (!vecA || !vecB || vecA.length !== vecB.length) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i++) {
    dot += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }

  normA = Math.sqrt(normA);
  normB = Math.sqrt(normB);

  if (normA === 0 || normB === 0) return 0;
  return dot / (normA * normB);
}

/**
 * Returns top N FAQ entries sorted by cosine similarity to the query embedding.
 * Exact port of Python get_similar_faq_entries().
 * @param {number[]} queryEmbedding - 1536-dim query vector
 * @param {number} limit - max results (default 5)
 * @returns {Array<{entry: Object, score: number}>}
 */
async function getSimilarFAQEntries(queryEmbedding, limit = 5) {
  // Fetch entries (filter in JS to avoid complex postgres-only query syntax)
  const entries = await prisma.faqEntry.findMany();

  const scored = [];
  for (const entry of entries) {
    if (!entry.embedding || entry.embedding.length === 0) continue;
    const similarity = cosineSimilarity(queryEmbedding, entry.embedding);
    scored.push({ entry, score: similarity });
  }

  // Sort descending by similarity
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

/**
 * Finds the nearest active cluster to the given question embedding.
 * Returns { cluster, similarity } or { cluster: null, similarity: 0 }.
 * Exact port of Python get_nearest_cluster().
 */
async function getNearestCluster(questionEmbedding) {
  const clusters = await prisma.questionCluster.findMany({
    where: { status: 'active' },
  });

  if (!clusters.length) return { cluster: null, similarity: 0 };

  let bestCluster = null;
  let bestSim = -1;

  for (const c of clusters) {
    if (!c.centroidEmbedding || c.centroidEmbedding.length === 0) continue;
    const sim = cosineSimilarity(questionEmbedding, c.centroidEmbedding);
    if (sim > bestSim) {
      bestSim = sim;
      bestCluster = c;
    }
  }

  return { cluster: bestCluster, similarity: bestSim > 0 ? bestSim : 0 };
}

module.exports = { cosineSimilarity, getSimilarFAQEntries, getNearestCluster };
