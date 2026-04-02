import { scrapeWebsite } from './scrape';
import { SearchResultInput, ClassifiedResult, extractAnglesFromWebsite, filterAndClassifyResults } from './openrouter';
import { searchContentForAngles } from './search';
import { extractEngagement } from '../utils/helpers';

export interface FinalOutput {
  url: string;
  platform: string;
  engagement: string;
  format: string;
  angle: string;
}

/**
 * Core business orchestrator: Scrapes URL, finds angles, searches social media, filters, formats, returns up to 10.
 */
export async function discoverContent(url: string): Promise<string> {
  try {
    // Step 1: Website Analysis
    const scrapedData = await scrapeWebsite(url);

    // Step 2: Extract Angles
    const angles = await extractAnglesFromWebsite(scrapedData);
    if (!angles || angles.length === 0) {
      return "No marketing angles could be determined from this website.";
    }

    // Step 3: Search Social Media Content
    const searchResults = await searchContentForAngles(angles);
    if (searchResults.length === 0) {
      return "No relevant social media results found based on the extracted angles.";
    }

    // Deduplicate search results
    const uniqueInputsMap = new Map<string, SearchResultInput>();
    searchResults.forEach(r => uniqueInputsMap.set(r.url, r));
    const uniqueInputs = Array.from(uniqueInputsMap.values());

    // Let's cap at 30 before sending to Grok to avoid large payloads
    const topResults = uniqueInputs.slice(0, 30);

    // Step 4: Filter out bad content and classify formats via Grok
    const classifications = await filterAndClassifyResults(topResults);

    // Create map of URL to classification for easy lookup
    const filterMap = new Map<string, ClassifiedResult>();
    if (classifications && classifications.length > 0) {
      classifications.forEach(c => filterMap.set(c.url, c));
    }

    // Step 5: Process valid results and limit to 10
    const finalOutputs: FinalOutput[] = [];

    for (const item of topResults) {
      const cls = filterMap.get(item.url);

      // If it exists in output classifications and is replicable:
      if (cls && cls.isReplicable) {
        finalOutputs.push({
          url: item.url,
          platform: item.platform,
          engagement: extractEngagement(item.title + " " + item.snippet),
          format: cls.format,
          angle: item.angle
        });

        if (finalOutputs.length >= 10) {
          break; // Hard limit reached
        }
      }
    }

    // Step 6: Formatting Output
    if (finalOutputs.length === 0) {
      return "No relevant replicable content found. Try another URL.";
    }

    let responseStr = "🔥 **Here are your highest performing replicable concepts:**\n\n";
    finalOutputs.forEach((output, index) => {
      responseStr += `${index + 1}.\n`;
      responseStr += `Link: ${output.url}\n`;
      responseStr += `Platform: ${output.platform}\n`;
      responseStr += `Engagement: ${output.engagement}\n`;
      responseStr += `Format: ${output.format}\n`;
      responseStr += `Angle: ${output.angle}\n\n`;
    });

    return responseStr;

  } catch (error: any) {
    console.error("Discover workflow failed:", error?.message);
    throw error;
  }
}
