/**
 * Validates if the given text is a valid HTTP/HTTPS URL.
 */
export function isValidUrl(string: string): boolean {
  try {
    const url = new URL(string);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch (_) {
    return false;
  }
}

/**
 * Tries to extract an engagement metric from a snippet or title.
 * Examples: "1.2M views", "450K Likes", etc.
 */
export function extractEngagement(text: string): string {
  const lowercaseText = text.toLowerCase();
  
  // Matches <number><K/M/B> views/likes 
  // e.g. 1.5M views, 500k likes
  const engagementRegex = /([0-9]+(?:.[0-9]+)?\s*[kmb]?\s*(?:views|likes|plays))/i;
  
  const match = lowercaseText.match(engagementRegex);
  if (match && match[0]) {
    return match[0].trim();
  }
  
  return "N/A";
}
