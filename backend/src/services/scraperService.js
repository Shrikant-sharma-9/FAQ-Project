'use strict';

const axios = require('axios');
const cheerio = require('cheerio');
const prisma = require('../config/prisma');
const { getEmbedding } = require('../ai/embeddings');
const { logger } = require('../utils/logger');

/**
 * Scrapes the live FAQ page at samagama.in, parses sections and questions,
 * generates embeddings, and upserts them into PostgreSQL.
 * Exact port of Python scraper.py.
 */
async function scrapeFAQ() {
  const faqUrl =
    process.env.SAMAGAMA_FAQ_URL || 'https://samagama.in/internship/faq';

  logger.info(`Fetching FAQ content from ${faqUrl}...`);

  let html;
  try {
    const response = await axios.get(faqUrl, { timeout: 20000 });
    html = response.data;
  } catch (error) {
    logger.error(`Network error: Unable to fetch live FAQ page: ${error.message}`);
    return false;
  }

  const $ = cheerio.load(html);

  try {
    // Step 1: Map Section IDs to Titles
    const sectionsMap = {};
    $('h2, h3').each(function () {
      const hId = $(this).attr('id');
      if (hId && hId.startsWith('s-')) {
        // Strip the anchor symbol (§) and whitespace
        const title = $(this).text().replace(/§/g, '').trim();
        sectionsMap[hId] = title;
      }
    });

    logger.info(
      `Found ${Object.keys(sectionsMap).length} FAQ sections: ${JSON.stringify(Object.values(sectionsMap))}`
    );

    // Step 2: Parse individual FAQ items
    let detailsTags = $('details.faq-q');
    if (detailsTags.length === 0) {
      logger.warn("No <details class='faq-q'> tags found. Trying all <details>.");
      detailsTags = $('details');
      if (detailsTags.length === 0) {
        logger.error('No <details> tags found at all.');
        return false;
      }
    }

    let count = 0;
    for (const el of detailsTags.toArray()) {
      const detail = $(el);
      const qId = detail.attr('id');
      if (!qId || !qId.startsWith('q-')) continue;

      const summary = detail.find('summary');
      if (!summary.length) continue;

      // Question Text — strip anchor symbol and trim
      const questionText = summary.text().replace(/§/g, '').trim();

      // Answer Text: content inside <details> excluding the <summary>
      const detailClone = detail.clone();
      detailClone.find('summary').remove();
      const answerText = detailClone.html().trim();

      // Determine Section ID from Question ID
      // Structure is q-A-B belonging to s-A
      const parts = qId.split('-');
      let sectionId = 's-unknown';
      if (parts.length >= 2) {
        sectionId = `s-${parts[1]}`;
      }

      const sectionTitle = sectionsMap[sectionId] || 'General Information';

      // Embed the question text
      logger.info(
        `Generating embedding for: ${qId} - ${questionText.substring(0, 40)}...`
      );
      const embedding = await getEmbedding(questionText);

      // Upsert: check if this entry exists by questionId
      const existing = await prisma.faqEntry.findUnique({
        where: { questionId: qId },
      });

      if (existing) {
        // Update existing scraped entry
        await prisma.faqEntry.update({
          where: { id: existing.id },
          data: {
            sectionId,
            sectionTitle,
            questionText,
            answerText,
            embedding,
            lastSyncedAt: new Date(),
          },
        });
      } else {
        // Create new entry
        await prisma.faqEntry.create({
          data: {
            questionId: qId,
            sectionId,
            sectionTitle,
            questionText,
            answerText,
            embedding,
            source: 'scraped',
            lastSyncedAt: new Date(),
          },
        });
      }

      count++;
    }

    logger.info(
      `Scrape completed successfully: ${count} FAQ entries upserted/updated in the database.`
    );
    return true;
  } catch (error) {
    logger.error(`Error while parsing and saving scraped FAQ: ${error.message}`);
    logger.error(error.stack);
    return false;
  }
}

module.exports = { scrapeFAQ };
