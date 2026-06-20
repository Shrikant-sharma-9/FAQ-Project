'use strict';

require('dotenv').config();
const { scrapeFAQ } = require('./src/services/scraperService');
const prisma = require('./src/config/prisma');

async function main() {
  console.log('Starting database seeding by scraping Samagama FAQ...');
  try {
    const success = await scrapeFAQ();
    if (success) {
      const count = await prisma.faqEntry.count();
      console.log(`Database seeded successfully! Total items in DB: ${count}`);
      process.exit(0);
    } else {
      console.error('Database seeding failed.');
      process.exit(1);
    }
  } catch (error) {
    console.error('Fatal seeding error:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
