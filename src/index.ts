import { bot } from './bot/bot';
import dotenv from 'dotenv';

dotenv.config();

console.log('Starting Telegram Bot with long-polling...');

// Start polling
bot.launch().then(() => {
  console.log('Bot is running!');
}).catch((error) => {
  console.error('Failed to start the bot:', error);
});

// Enable graceful stop
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
