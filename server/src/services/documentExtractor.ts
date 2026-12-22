import pdfParse from 'pdf-parse';
import {
  KNOWN_BRANDS,
  extractedEntitiesSchema,
  type ExtractedEntities,
} from '@scamcase/shared';

const URL_REGEX = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;
const BARE_DOMAIN_REGEX =
  /\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|in|org|net|xyz|top|click|link|co\.in|co\.uk|io|ai|info|biz|shop|online|live|site|support)\b(?:\/[^\s<>"{}|\\^`[\]]*)?/gi;
const EMAIL_REGEX = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g;
const UPI_ID_REGEX = /\b[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}\b/g;
const PHONE_REGEX = /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,5})[\s.-]?\d{3,5}[\s.-]?\d{3,5}\b/g;
const AMOUNT_REGEX =
  /(?:₹|INR|Rs\.?|USD|\$|EUR|€|£)\s?\d[\d,]*(?:\.\d{1,2})?|\b\d[\d,]*(?:\.\d{1,2})?\s?(?:INR|USD|EUR|Rupees)\b/gi;
const ISO_DATE_REGEX =
  /\b\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)?\b/g;

function uniqueClean(values: string[]): string[] {
  return Array.from(new Set(values.map((v) => v.trim()).filter(Boolean)));
}

export async function extractTextFromUploadedFile(
  buffer: Buffer,
  mimeType: string
): Promise<{ text: string | null; isImage: boolean }> {
  if (mimeType === 'application/pdf') {
    const parsed = await pdfParse(buffer);
    const cleaned = parsed.text.replace(/\s+\n/g, '\n').trim();
    return { text: cleaned || null, isImage: false };
  }

  if (mimeType === 'text/plain') {
    const cleaned = buffer.toString('utf8').trim();
    return { text: cleaned || null, isImage: false };
  }

  if (mimeType.startsWith('image/')) {
    return { text: null, isImage: true };
  }

  return { text: null, isImage: false };
}

/**
 * Deterministic regex + brand matcher used both for fast pre-extraction
 * and to guarantee no URLs, emails, or UPI IDs are missed by the LLM.
 */
export function extractDeterministicEntities(text: string): ExtractedEntities {
  const urls = new Set<string>();
  for (const match of text.match(URL_REGEX) ?? []) {
    urls.add(match.replace(/[.,;!?)]+$/, ''));
  }

  const emails = uniqueClean(text.match(EMAIL_REGEX) ?? []);
  const emailSet = new Set(emails.map((e) => e.toLowerCase()));

  // Parse upi://pay?pa=...&pn=...&am=...
  const upiIds = new Set<string>();
  const names = new Set<string>();
  const amounts = new Set<string>(text.match(AMOUNT_REGEX) ?? []);

  const upiUriMatches = text.match(/upi:\/\/pay\?[^\s]+/gi) ?? [];
  for (const uri of upiUriMatches) {
    try {
      const parsed = new URL(uri);
      const pa = parsed.searchParams.get('pa');
      const pn = parsed.searchParams.get('pn');
      const am = parsed.searchParams.get('am');
      const cu = parsed.searchParams.get('cu') || 'INR';
      if (pa) upiIds.add(pa.trim());
      if (pn) names.add(decodeURIComponent(pn).trim());
      if (am) amounts.add(`${cu === 'INR' ? '₹' : `${cu} `}${am}`);
    } catch {
      // Ignore malformed URI
    }
  }

  for (const candidate of text.match(UPI_ID_REGEX) ?? []) {
    // Distinguish UPI VPAs (usually no dot after @, e.g., @okaxis, @ybl) from emails
    const lower = candidate.toLowerCase();
    const domainPart = lower.split('@')[1] ?? '';
    if (!emailSet.has(lower) && !domainPart.includes('.')) {
      upiIds.add(candidate);
    }
  }

  // Catch bare domains if not already part of URLs or emails
  for (const domainMatch of text.match(BARE_DOMAIN_REGEX) ?? []) {
    const cleaned = domainMatch.replace(/[.,;!?)]+$/, '');
    const lower = cleaned.toLowerCase();
    const insideEmail = Array.from(emailSet).some((e) => e.endsWith(`@${lower}`));
    const insideUrl = Array.from(urls).some((u) => u.toLowerCase().includes(lower));
    if (!insideEmail && !insideUrl) {
      urls.add(`https://${cleaned}`);
    }
  }

  const phoneNumbers = uniqueClean(
    (text.match(PHONE_REGEX) ?? []).filter((p) => {
      const digits = p.replace(/\D/g, '');
      return digits.length >= 10 && digits.length <= 15;
    })
  );

  const dates = uniqueClean(text.match(ISO_DATE_REGEX) ?? []);

  const lowerText = text.toLowerCase();
  const claimedBrands: string[] = [];
  for (const brandDef of KNOWN_BRANDS) {
    if (brandDef.aliases.some((alias) => lowerText.includes(alias))) {
      claimedBrands.push(brandDef.brand);
    }
  }

  let eventTimestamp: string | null = null;
  for (const d of dates) {
    const parsedDate = new Date(d);
    if (!Number.isNaN(parsedDate.getTime())) {
      eventTimestamp = parsedDate.toISOString();
      break;
    }
  }

  return extractedEntitiesSchema.parse({
    names: Array.from(names),
    claimedBrands: uniqueClean(claimedBrands),
    phoneNumbers,
    emails,
    upiIds: Array.from(upiIds),
    amounts: uniqueClean(Array.from(amounts)),
    dates,
    urls: Array.from(urls),
    claims: [],
    eventTimestamp,
  });
}

export function mergeExtractedEntities(
  primary: ExtractedEntities,
  secondary: ExtractedEntities
): ExtractedEntities {
  return extractedEntitiesSchema.parse({
    names: uniqueClean([...primary.names, ...secondary.names]),
    claimedBrands: uniqueClean([...primary.claimedBrands, ...secondary.claimedBrands]),
    phoneNumbers: uniqueClean([...primary.phoneNumbers, ...secondary.phoneNumbers]),
    emails: uniqueClean([...primary.emails, ...secondary.emails]),
    upiIds: uniqueClean([...primary.upiIds, ...secondary.upiIds]),
    amounts: uniqueClean([...primary.amounts, ...secondary.amounts]),
    dates: uniqueClean([...primary.dates, ...secondary.dates]),
    urls: uniqueClean([...primary.urls, ...secondary.urls]),
    claims: uniqueClean([...primary.claims, ...secondary.claims]),
    eventTimestamp: primary.eventTimestamp ?? secondary.eventTimestamp ?? null,
    summary: primary.summary ?? secondary.summary,
  });
}
