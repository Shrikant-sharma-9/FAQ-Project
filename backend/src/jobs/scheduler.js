'use strict';

const cron = require('node-cron');
const { runClusteringJob } = require('../services/clusteringService');
const { scrapeFAQ } = require('../services/scraperService');
const { logger } = require('../utils/logger');

// Starts background cron jobs equivalent to the asyncio tasks in FastAPI main.py:
//   - Hourly clustering job  (runs every hour on the hour,  '0 * * * *')
//   - Daily scrape/sync job  (runs at configurable interval via SCRAPE_INTERVAL_HOURS env var)
//
// node-cron expression examples:
//   every hour at :00          -> '0 * * * *'
//   every day at midnight      -> '0 0 * * *'  (SCRAPE_INTERVAL_HOURS=24)
//   every N hours              -> '0 *-div-N * * *' pattern (built dynamically below)
function startScheduler() {
  const scrapeIntervalHours = parseInt(
    process.env.SCRAPE_INTERVAL_HOURS || '24',
    10
  );

  // ── Hourly clustering job ─────────────────────────────────────────────────
  cron.schedule('0 * * * *', async () => {
    logger.info('Scheduled Background Task: Starting hourly question clustering...');
    try {
      const { promoted, total } = await runClusteringJob();
      logger.info(
        `Scheduled Background Task: Clustered ${total} items, promoted ${promoted} clusters.`
      );
    } catch (err) {
      logger.error(`Scheduled Background Task Error (Clustering): ${err.message}`);
    }
  });

  // ── Daily / interval scrape job ───────────────────────────────────────────
  // Build a cron expression from SCRAPE_INTERVAL_HOURS:
  //   1  → every hour ('0 * * * *')
  //   2  → every 2 hours ('0 */2 * * *')
  //   24 → daily at midnight ('0 0 * * *')
  let scrapeExpression;
  if (scrapeIntervalHours === 24) {
    scrapeExpression = '0 0 * * *';
  } else if (scrapeIntervalHours === 1) {
    scrapeExpression = '0 * * * *';
  } else {
    scrapeExpression = `0 */${scrapeIntervalHours} * * *`;
  }

  cron.schedule(scrapeExpression, async () => {
    logger.info(
      'Scheduled Background Task: Syncing database FAQ entries from samagama.in...'
    );
    try {
      const success = await scrapeFAQ();
      logger.info(`Scheduled Background Task: Sync complete. Status: ${success}`);
    } catch (err) {
      logger.error(`Scheduled Background Task Error (Sync): ${err.message}`);
    }
  });

  logger.info(
    `Background scheduler started — clustering: hourly | scrape: every ${scrapeIntervalHours}h (cron: ${scrapeExpression})`
  );
}

module.exports = { startScheduler };
