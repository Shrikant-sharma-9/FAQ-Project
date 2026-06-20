const { logger } = require('../utils/logger');

/**
 * Generates an AI-drafted FAQ answer using OpenAI GPT-4o (or fallback).
 * Exact port of the Python generate_ai_draft() logic from routes.py.
 */
async function generateDraft(canonicalQuestion, variantsText) {
  const prompt =
    `You are the FAQ Drafting assistant for the Vicharanashala Internship (samagama.in).\n` +
    `We have clustered several similar user questions into one topic.\n\n` +
    `Canonical Question: ${canonicalQuestion}\n` +
    `User question variants:\n${variantsText}\n\n` +
    `Task: Write a clear, concise, and highly professional FAQ answer in Markdown.\n` +
    `Keep the tone encouraging, clear, and direct. Do not include introductory text like 'Here is your draft'. Just return the draft answer itself.`;

  const openaiKey = process.env.OPENAI_API_KEY;
  if (openaiKey) {
    try {
      const OpenAI = require('openai');
      const client = new OpenAI({ apiKey: openaiKey });
      const response = await client.chat.completions.create({
        model: 'gpt-4o',
        messages: [
          {
            role: 'system',
            content:
              'You are a professional documentation writer for a university research lab.',
          },
          { role: 'user', content: prompt },
        ],
        temperature: 0.7,
        max_tokens: 500,
      });
      const draft = response.choices[0].message.content.trim();
      return { canonical_question: canonicalQuestion, draft, engine: 'GPT-4o' };
    } catch (error) {
      logger.warn(`OpenAI completion failed: ${error.message}`);
    }
  }

  // Local fallback draft text
  const fallbackDraft =
    `Thank you for asking. Regarding **'${canonicalQuestion}'**, ` +
    `please note that the Vicharanashala internship requires full commitment (6-10 hours daily). ` +
    `All schedules, orientation stands, or details are managed via the samagama.in platform portal. ` +
    `If you have individual constraints, please discuss them directly with your assigned mentor during the daily standups. (Draft generated offline)`;

  return {
    canonical_question: canonicalQuestion,
    draft: fallbackDraft,
    engine: 'offline_generator',
  };
}

module.exports = { generateDraft };
