import { Telegraf, Context } from 'telegraf';
import dotenv from 'dotenv';
import { discoverContent } from '../services/filter';
import { isValidUrl } from '../utils/helpers';

dotenv.config();

const token = process.env.TELEGRAM_BOT_TOKEN;

if (!token) {
  throw new Error('TELEGRAM_BOT_TOKEN must be provided!');
}

export const bot = new Telegraf(token);

// Basic Start Command
bot.command('start', (ctx: Context) => {
  ctx.reply(
    'Welcome to the Content Discovery Bot! 👋\n\n' +
    'Send me a website URL and I will find 10 organic, high-performing pieces of content ' +
    '(from TikTok, Instagram, or Facebook) with reusable marketing angles.'
  );
});

// Handle incoming text
bot.on('text', async (ctx) => {
  const url = ctx.message.text.trim();

  // 1. Validation
  if (!isValidUrl(url)) {
    return ctx.reply('⚠️ Please send a valid website URL (must start with http:// or https://).');
  }

  // 2. Feedback
  const processingMessage = await ctx.reply('⏳ Analyzing website and searching for content... This might take a minute.');

  try {
    // 3. Process the URL
    const results = await discoverContent(url);
    
    // 4. Return Output
    await ctx.reply(results, { parse_mode: 'Markdown' });

  } catch (error: any) {
    console.error('Bot processing error:', error);
    await ctx.reply('❌ Sorry, an error occurred while processing your request. Please try again later.');
  } finally {
    // Optionally remove or update the processing message
    try {
      await ctx.telegram.editMessageText(
        ctx.chat.id,
        processingMessage.message_id,
        undefined,
        '✅ Processing complete!'
      );
    } catch (e) {
      // Ignored if it was deleted
    }
  }
});
