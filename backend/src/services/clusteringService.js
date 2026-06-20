'use strict';

const prisma = require('../config/prisma');
const { getNearestCluster } = require('./similarityService');
const { logger } = require('../utils/logger');

/**
 * Background clustering job executing the leader clustering algorithm.
 * Groups semantically similar queries and promotes them if occurrence count >= threshold.
 * Exact port of Python run_clustering_job().
 * @returns {{ promoted: number, total: number }}
 */
async function runClusteringJob() {
  const globalThreshold = parseInt(process.env.CLUSTER_THRESHOLD || '5', 10);

  // 1. Fetch pending questions sorted by creation date
  const pendingQuestions = await prisma.userQuestion.findMany({
    where: { status: 'pending_cluster' },
    orderBy: { createdAt: 'asc' },
  });

  if (!pendingQuestions.length) {
    return { promoted: 0, total: 0 };
  }

  logger.info(
    `Starting clustering: Found ${pendingQuestions.length} pending user questions.`
  );

  let promotedCount = 0;
  let totalClustered = 0;

  for (const q of pendingQuestions) {
    if (!q.embedding || q.embedding.length === 0) continue;

    const qEmb = q.embedding;

    // 2. Find closest active cluster centroid
    const { cluster: nearestCluster, similarity } =
      await getNearestCluster(qEmb);

    // 3. If similarity exceeds 0.75, merge question into the cluster
    if (nearestCluster && similarity > 0.75) {
      logger.info(
        `Matching question '${q.questionText.substring(0, 40)}' to cluster '${nearestCluster.canonicalQuestion.substring(0, 40)}' (Similarity: ${similarity.toFixed(4)})`
      );

      // Update the question
      await prisma.userQuestion.update({
        where: { id: q.id },
        data: {
          clusterId: nearestCluster.id,
          status: 'clustered',
        },
      });

      // Update the cluster
      const clusterDoc = await prisma.questionCluster.findUnique({
        where: { id: nearestCluster.id },
      });

      if (!clusterDoc) continue;

      const oldCount = clusterDoc.occurrenceCount;
      const newCount = oldCount + 1;
      let newCentroidEmbedding = clusterDoc.centroidEmbedding;
      let status = clusterDoc.status;
      let promotedAt = clusterDoc.promotedAt;

      // Calculate running average centroid embedding
      if (clusterDoc.centroidEmbedding && clusterDoc.centroidEmbedding.length > 0) {
        const newCentroid = new Float32Array(qEmb.length);
        for (let i = 0; i < qEmb.length; i++) {
          newCentroid[i] =
            (clusterDoc.centroidEmbedding[i] * oldCount + qEmb[i]) / newCount;
        }

        // Normalize to unit length
        let norm = 0;
        for (let i = 0; i < newCentroid.length; i++) {
          norm += newCentroid[i] * newCentroid[i];
        }
        norm = Math.sqrt(norm);
        if (norm > 0) {
          for (let i = 0; i < newCentroid.length; i++) {
            newCentroid[i] /= norm;
          }
        }

        newCentroidEmbedding = Array.from(newCentroid);
      }

      // 5. Check if cluster has crossed threshold for promotion
      if (
        clusterDoc.status === 'active' &&
        newCount >= clusterDoc.threshold
      ) {
        status = 'promoted';
        promotedAt = new Date();
        promotedCount++;
        logger.info(
          `Cluster '${clusterDoc.canonicalQuestion.substring(0, 40)}' PROMOTED to review queue. (Occurrences: ${newCount})`
        );
      }

      await prisma.questionCluster.update({
        where: { id: clusterDoc.id },
        data: {
          occurrenceCount: newCount,
          centroidEmbedding: newCentroidEmbedding,
          status,
          promotedAt,
        },
      });
    }
    // 4. Otherwise, establish a new cluster seed
    else {
      logger.info(
        `Establishing new cluster seed for question: '${q.questionText.substring(0, 40)}'`
      );

      const newCluster = await prisma.questionCluster.create({
        data: {
          canonicalQuestion: q.questionText,
          centroidEmbedding: qEmb,
          occurrenceCount: 1,
          threshold: globalThreshold,
          status: 'active',
        },
      });

      await prisma.userQuestion.update({
        where: { id: q.id },
        data: {
          clusterId: newCluster.id,
          status: 'clustered',
        },
      });
    }

    totalClustered++;
  }

  logger.info(
    `Clustering job finished. Total clustered: ${totalClustered}, Promoted clusters: ${promotedCount}`
  );
  return { promoted: promotedCount, total: totalClustered };
}

module.exports = { runClusteringJob };
