import axios from 'axios';
import * as cheerio from 'cheerio';

export interface ScrapedData {
  url: string;
  title: string;
  metaDescription: string;
  headings: string[];
}

/**
 * Scrapes a website and extracts its title, meta description, and primary headings.
 * @param url The URL of the website to scrape
 */
export async function scrapeWebsite(url: string): Promise<ScrapedData> {
  try {
    const response = await axios.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
      },
      timeout: 10000 // 10 seconds timeout
    });
    
    const html = response.data;
    const $ = cheerio.load(html);
    
    const title = $('title').text().trim();
    
    // Attempt to get meta description
    const metaDescription = $('meta[name="description"]').attr('content')?.trim() 
      || $('meta[property="og:description"]').attr('content')?.trim() 
      || '';
      
    // Extract h1 and h2 headings
    const headings: string[] = [];
    $('h1, h2').each((_, element) => {
      const text = $(element).text().trim();
      if (text && !headings.includes(text)) {
        headings.push(text);
      }
    });

    return {
      url,
      title,
      metaDescription,
      headings: headings.slice(0, 15), // Limit to top 15 headings to avoid massive payloads
    };
  } catch (error: any) {
    if (axios.isAxiosError(error)) {
      throw new Error(`Failed to fetch website: ${error.message}`);
    }
    throw new Error('An unexpected error occurred while scraping the website.');
  }
}
