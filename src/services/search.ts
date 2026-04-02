import axios from 'axios';
import dotenv from 'dotenv';
import { Angle, SearchResultInput } from './openrouter';

dotenv.config();

const SERPAPI_KEY = process.env.SERPAPI_KEY;

export interface RawSearchResult {
  link: string;
  title: string;
  snippet: string;
}

/**
 * Executes a SerpAPI google search using the given query.
 */
async function executeGoogleSearch(query: string): Promise<RawSearchResult[]> {
  if (!SERPAPI_KEY) {
    throw new Error('SERPAPI_KEY is missing in environment variables.');
  }

  try {
    const response = await axios.get('https://serpapi.com/search.json', {
      params: {
        engine: 'google',
        q: query,
        api_key: SERPAPI_KEY,
        num: 5 // Get top 5 results per query to save tokens & overhead
      }
    });

    const results = response.data.organic_results || [];
    
    return results.map((result: any) => ({
      link: result.link,
      title: result.title,
      snippet: result.snippet || ''
    }));
  } catch (error: any) {
    console.error(`Failed to execute SerpAPI search for query: ${query}`, error?.message);
    return []; // Fail gracefully, return empty slice
  }
}

/**
 * Fetches content for each extracted angle from TikTok, Instagram, and Facebook.
 * We combine operators `site:tiktok.com OR site:instagram.com OR site:facebook.com`
 * to minimize the number of API calls made.
 */
export async function searchContentForAngles(angles: Angle[]): Promise<SearchResultInput[]> {
  const allResults: SearchResultInput[] = [];

  for (const item of angles) {
    const query = `site:tiktok.com OR site:instagram.com OR site:facebook.com "${item.angle}"`;
    
    const organicResults = await executeGoogleSearch(query);

    for (const res of organicResults) {
      let platform = 'Unknown';
      if (res.link.includes('tiktok.com')) platform = 'TikTok';
      if (res.link.includes('instagram.com')) platform = 'Instagram';
      if (res.link.includes('facebook.com')) platform = 'Facebook';

      allResults.push({
        url: res.link,
        title: res.title,
        snippet: res.snippet,
        platform,
        angle: item.angle
      });
    }

    // Optional slightly delay to avoid rate limit spikes on SerpAPI
    await new Promise(resolve => setTimeout(resolve, 500));
  }

  return allResults;
}
