import { KNOWN_BRANDS, SUSPICIOUS_TLDS } from '@scamcase/shared';

export interface BrandLookalikeResult {
  isLookalike: boolean;
  matchedBrand: string | null;
  reason: string | null;
  suspiciousTld: boolean;
  isOfficialDomain: boolean;
}

const HOMOGLYPH_MAP: Record<string, string> = {
  '0': 'o',
  '1': 'l',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '8': 'b',
  '@': 'a',
  $: 's',
};

export function normalizeHomoglyphs(input: string): string {
  let out = input.toLowerCase();
  out = out.replace(/rn/g, 'm').replace(/vv/g, 'w');
  return out
    .split('')
    .map((ch) => HOMOGLYPH_MAP[ch] ?? ch)
    .join('');
}

export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));

  for (let i = 0; i <= m; i++) dp[i]![0] = i;
  for (let j = 0; j <= n; j++) dp[0]![j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i]![j] = Math.min(
        dp[i - 1]![j]! + 1,
        dp[i]![j - 1]! + 1,
        dp[i - 1]![j - 1]! + cost
      );
    }
  }
  return dp[m]![n]!;
}

export function extractRegistrableDomain(hostname: string): string {
  const clean = hostname.toLowerCase().replace(/\.$/, '');
  const parts = clean.split('.').filter(Boolean);
  if (parts.length <= 2) return clean;
  const secondLevel = parts[parts.length - 2] ?? '';
  const tld = parts[parts.length - 1] ?? '';
  if (
    parts.length >= 3 &&
    ['co', 'com', 'org', 'net', 'gov', 'ac'].includes(secondLevel) &&
    tld.length === 2
  ) {
    return parts.slice(-3).join('.');
  }
  return parts.slice(-2).join('.');
}

export function checkBrandTyposquatting(
  hostname: string,
  claimedBrands: string[] = []
): BrandLookalikeResult {
  const cleanHost = hostname.toLowerCase().replace(/^www\./, '');
  const registrable = extractRegistrableDomain(cleanHost);
  const tld = cleanHost.split('.').pop() ?? '';
  const suspiciousTld = SUSPICIOUS_TLDS.has(tld);

  // First check if domain is an official domain of any known brand
  for (const brandDef of KNOWN_BRANDS) {
    if (
      brandDef.officialDomains.some(
        (official) => cleanHost === official || cleanHost.endsWith(`.${official}`)
      )
    ) {
      return {
        isLookalike: false,
        matchedBrand: brandDef.brand,
        reason: null,
        suspiciousTld,
        isOfficialDomain: true,
      };
    }
  }

  const hostBase = registrable.split('.')[0] ?? cleanHost;
  const normalizedBase = normalizeHomoglyphs(hostBase);
  const tokens = normalizedBase.split(/[^a-z0-9]+/).filter(Boolean);

  // Prioritize claimed brands, then check all known brands
  const orderedBrands = [
    ...KNOWN_BRANDS.filter((b) =>
      claimedBrands.some((cb) => cb.toLowerCase().includes(b.brand.toLowerCase()))
    ),
    ...KNOWN_BRANDS.filter(
      (b) => !claimedBrands.some((cb) => cb.toLowerCase().includes(b.brand.toLowerCase()))
    ),
  ];

  for (const brandDef of orderedBrands) {
    const brandSlug = brandDef.brand.toLowerCase().replace(/\s+/g, '');
    const primaryOfficial = brandDef.officialDomains[0] ?? `${brandSlug}.com`;

    // 1. Direct or homoglyph-normalized brand substring in domain (e.g. amaz0n-verify-pay.xyz)
    if (
      normalizedBase.includes(brandSlug) ||
      tokens.some((t) => t === brandSlug || levenshteinDistance(t, brandSlug) <= 1)
    ) {
      return {
        isLookalike: true,
        matchedBrand: brandDef.brand,
        reason: `Domain "${cleanHost}" mimics ${brandDef.brand} (homoglyph/keyword match) while official domains are ${brandDef.officialDomains.join(', ')}.`,
        suspiciousTld,
        isOfficialDomain: false,
      };
    }

    // 2. Edit distance against primary official SLD (e.g., amzon.com, paypa1.com)
    const officialSld = primaryOfficial.split('.')[0] ?? brandSlug;
    if (
      officialSld.length >= 4 &&
      (levenshteinDistance(hostBase, officialSld) <= 2 ||
        levenshteinDistance(normalizedBase, officialSld) <= 1)
    ) {
      return {
        isLookalike: true,
        matchedBrand: brandDef.brand,
        reason: `Domain "${cleanHost}" is within 1-2 character edits of official ${brandDef.brand} domain "${primaryOfficial}".`,
        suspiciousTld,
        isOfficialDomain: false,
      };
    }

    // 3. Punycode IDN homograph attack
    if (cleanHost.includes('xn--') && claimedBrands.length > 0) {
      return {
        isLookalike: true,
        matchedBrand: claimedBrands[0] ?? brandDef.brand,
        reason: `Domain "${cleanHost}" uses Punycode (xn--), a common technique for internationalized homograph spoofing.`,
        suspiciousTld,
        isOfficialDomain: false,
      };
    }
  }

  // Brand was explicitly claimed in text, yet the domain does not match any official domain for that brand
  if (claimedBrands.length > 0) {
    const matchedKnown = KNOWN_BRANDS.find((b) =>
      claimedBrands.some((cb) => cb.toLowerCase().includes(b.brand.toLowerCase()))
    );
    if (matchedKnown) {
      return {
        isLookalike: true,
        matchedBrand: matchedKnown.brand,
        reason: `Evidence claims to represent ${matchedKnown.brand}, but links to unaffiliated domain "${cleanHost}" instead of ${matchedKnown.officialDomains.join(', ')}.`,
        suspiciousTld,
        isOfficialDomain: false,
      };
    }
  }

  return {
    isLookalike: false,
    matchedBrand: null,
    reason: null,
    suspiciousTld,
    isOfficialDomain: false,
  };
}
