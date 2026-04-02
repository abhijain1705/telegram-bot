import dotenv from 'dotenv';
import { ScrapedData } from './scrape';

dotenv.config();

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';
const PRIMARY_MODEL = 'meta-llama/llama-3.3-70b-instruct:free';
const FALLBACK_MODEL = 'meta-llama/llama-3.3-70b-instruct';
const RETRY_DELAY_MS = 1500;
const INTER_CALL_DELAY_MS = 400;

// ---------------------------------------------------------------------------
// Exported interfaces (identical shape to previous services for drop-in compat)
// ---------------------------------------------------------------------------

export interface Angle {
  angle: string;
}

export interface SearchResultInput {
  url: string;
  title: string;
  snippet: string;
  platform: string;
  angle: string;
}

export type ContentFormat =
  | 'meme'
  | 'slideshow'
  | 'animation'
  | 'text-on-screen'
  | 'screen recording'
  | 'unknown';

export interface ClassifiedResult {
  url: string;
  isReplicable: boolean;
  format: ContentFormat;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Strips markdown code fences from a response string.
 * e.g. ```json … ``` → raw JSON
 */
function stripCodeFences(text: string): string {
  return text
    .replace(/^```(?:json)?[ \t]*\n?/im, '')
    .replace(/\n?```[ \t]*$/im, '')
    .trim();
}

/**
 * Attempts to extract a JSON array substring from a potentially noisy string.
 * Useful when the model prepends/appends explanation text.
 */
function extractJsonArray(text: string): string {
  const start = text.indexOf('[');
  const end = text.lastIndexOf(']');
  if (start !== -1 && end !== -1 && end > start) {
    return text.slice(start, end + 1);
  }
  return text;
}

/**
 * Sends a single chat-completion request to OpenRouter.
 * Tries the free model first; on model-specific errors, falls back to the standard model.
 */
async function callOpenRouterOnce(prompt: string, useFallback = false): Promise<string> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY is not set in environment variables.');
  }

  const model = useFallback ? FALLBACK_MODEL : PRIMARY_MODEL;

  const response = await fetch(OPENROUTER_API_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://github.com/telegram-content-bot',
      'X-Title': 'Telegram Content Discovery Bot',
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`OpenRouter API error ${response.status}: ${errorText}`);
  }

  const data = await response.json() as {
    choices: Array<{ message: { content: string } }>;
  };

  const content = data.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new Error('OpenRouter returned an empty response.');
  }

  console.log(`[OpenRouter] (model: ${model}) response:`, content);
  return content;
}

/**
 * Exported helper: calls OpenRouter with one automatic retry.
 * Tries free model → on failure retries with fallback model.
 * Returns trimmed text or throws after both attempts fail.
 */
export async function callOpenRouter(prompt: string): Promise<string> {
  try {
    return await callOpenRouterOnce(prompt, false);
  } catch (firstError) {
    console.error('[OpenRouter] First attempt failed, retrying with fallback model…', firstError);
    await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS));
    try {
      return await callOpenRouterOnce(prompt, true);
    } catch (secondError) {
      console.error('[OpenRouter] Second attempt also failed.', secondError);
      throw secondError;
    }
  }
}

// ---------------------------------------------------------------------------
// Public AI functions
// ---------------------------------------------------------------------------

/**
 * Extracts 5–7 marketing angles from scraped website content.
 */
export async function extractAnglesFromWebsite(data: ScrapedData): Promise<Angle[]> {
  const prompt = `Analyze the following website content and extract 5 to 7 marketing angles.

Return ONLY valid JSON in this format — no explanation, no markdown, no extra text:
[
  { "angle": "Before vs After transformation" },
  { "angle": "Curiosity hook" },
  { "angle": "Top 5 mistakes" }
]

Website Title: ${data.title}
Website Description: ${data.metaDescription}
Key Headings:
${data.headings.map(h => `- ${h}`).join('\n')}`;

  let rawContent: string;
  try {
    rawContent = await callOpenRouter(prompt);
  } catch (error) {
    console.error('[OpenRouter] extractAnglesFromWebsite failed:', error);
    throw new Error('AI processing failed. Please try again.');
  }

  // Clean fences then try to isolate JSON array
  const cleaned = extractJsonArray(stripCodeFences(rawContent));

  try {
    const angles: Angle[] = JSON.parse(cleaned);
    return angles.slice(0, 7);
  } catch (parseError) {
    console.error('[OpenRouter] Failed to parse angle JSON:', cleaned);
    throw new Error('AI processing failed. Please try again.');
  }
}

/**
 * Evaluates search results for replicability and classifies their format.
 * Processes each result individually to keep prompts small and predictable.
 */
export async function filterAndClassifyResults(
  results: SearchResultInput[]
): Promise<ClassifiedResult[]> {
  if (results.length === 0) return [];

  const validFormats: ContentFormat[] = [
    'meme',
    'slideshow',
    'animation',
    'text-on-screen',
    'screen recording',
  ];

  // 🔥 limit results (VERY IMPORTANT)
  const limitedResults = results.slice(0, 6);

  const batchSize = 2; // process 2 at a time
  const output: ClassifiedResult[] = [];

  for (let i = 0; i < limitedResults.length; i += batchSize) {
    const batch = limitedResults.slice(i, i + batchSize);

    const promises = batch.map(async (item) => {
      const prompt = `Analyze this content and return JSON:

{
  "replicable": true or false,
  "format": "meme | slideshow | animation | text-on-screen | screen recording"
}

Rules:
- replicable = false if person speaking, high production, watermark
- return ONLY JSON, no explanation

Content:
Title: ${item.title}
Snippet: ${item.snippet}`;

      try {
        const raw = await callOpenRouter(prompt);

        const cleaned = raw
          .replace(/```json|```/g, '')
          .trim();

        const parsed = JSON.parse(cleaned);

        const format = validFormats.includes(parsed.format)
          ? parsed.format
          : 'unknown';

        return {
          url: item.url,
          isReplicable: parsed.replicable === true,
          format,
        };
      } catch (err) {
        console.error('[Optimized] Failed:', item.url, err);
        return {
          url: item.url,
          isReplicable: false,
          format: 'unknown',
        };
      }
    });

    const batchResults = await Promise.all(promises);
    output.push(...batchResults);

    // 🔥 delay between batches (VERY IMPORTANT)
    await new Promise((r) => setTimeout(r, 1200));
  }

  return output;
}
