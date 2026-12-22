import { urlFindingsSchema, type UrlCheckFindings } from '@scamcase/shared';
import { env } from '../../config/env';
import { checkBrandTyposquatting } from './brandTyposquatting';
import { inspectDomainAndUrl } from './domainInspector';

async function checkGoogleSafeBrowsing(url: string): Promise<{ flagged: boolean; threatTypes: string[] }> {
  if (!env.GOOGLE_SAFE_BROWSING_API_KEY) {
    return { flagged: false, threatTypes: [] };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const endpoint = `https://safebrowsing.googleapis.com/v4/threatMatches:find?key=${encodeURIComponent(
      env.GOOGLE_SAFE_BROWSING_API_KEY
    )}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client: { clientId: 'ai-scamcase-investigator', clientVersion: '1.0.0' },
        threatInfo: {
          threatTypes: ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE', 'POTENTIALLY_HARMFUL_APPLICATION'],
          platformTypes: ['ANY_PLATFORM'],
          threatEntryTypes: ['URL'],
          threatEntries: [{ url }],
        },
      }),
    });

    if (!res.ok) return { flagged: false, threatTypes: [] };
    const data = (await res.json()) as { matches?: Array<{ threatType?: string }> };
    const threatTypes = (data.matches ?? [])
      .map((m) => m.threatType)
      .filter((t): t is string => Boolean(t));
    return { flagged: threatTypes.length > 0, threatTypes };
  } catch {
    return { flagged: false, threatTypes: [] };
  } finally {
    clearTimeout(timer);
  }
}

export async function lookupWebReputation(query: string): Promise<{
  provider: string;
  snippets: string[];
}> {
  if (!env.SERPER_API_KEY) {
    return {
      provider: 'local_heuristics',
      snippets: [
        'External web search API key (SERPER_API_KEY) not configured; relying on DNS, TLS, RDAP domain-age, and brand lookalike checks.',
      ],
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch('https://google.serper.dev/search', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-API-KEY': env.SERPER_API_KEY,
      },
      body: JSON.stringify({ q: `"${query}" scam OR phishing OR fraud OR official`, num: 4 }),
    });
    if (!res.ok) {
      return { provider: 'serper', snippets: [] };
    }
    const data = (await res.json()) as {
      organic?: Array<{ title?: string; snippet?: string; link?: string }>;
    };
    const snippets = (data.organic ?? []).map(
      (item) => `${item.title ?? ''}: ${item.snippet ?? ''} (${item.link ?? ''})`
    );
    return { provider: 'serper', snippets };
  } catch {
    return { provider: 'serper', snippets: [] };
  } finally {
    clearTimeout(timer);
  }
}

export async function runFullUrlCheck(
  rawUrl: string,
  claimedBrands: string[] = [],
  options?: { skipNetworkProbes?: boolean }
): Promise<{
  domain: string;
  isSuspicious: boolean;
  findings: UrlCheckFindings;
}> {
  const inspection = await inspectDomainAndUrl(rawUrl, options);
  const lookalike = checkBrandTyposquatting(inspection.domain, claimedBrands);
  const safeBrowsing = options?.skipNetworkProbes
    ? { flagged: false, threatTypes: [] }
    : await checkGoogleSafeBrowsing(inspection.normalizedUrl);

  const riskFlags: string[] = [];
  let riskScore = 0;

  if (lookalike.isLookalike && lookalike.reason) {
    riskFlags.push(lookalike.reason);
    riskScore += 55;
  }

  if (lookalike.suspiciousTld) {
    riskFlags.push(`Uses high-risk TLD commonly abused in phishing (.${inspection.domain.split('.').pop()})`);
    riskScore += 20;
  }

  if (inspection.isIpAddress) {
    riskFlags.push('URL points directly to a raw IP address instead of a verified company domain.');
    riskScore += 35;
  }

  if (!inspection.usesHttps) {
    riskFlags.push('Uses unencrypted HTTP instead of HTTPS.');
    riskScore += 15;
  }

  if (inspection.domainAgeDays !== null && inspection.domainAgeDays < 60) {
    riskFlags.push(`Newly registered domain (${inspection.domainAgeDays} days old).`);
    riskScore += 30;
  }

  if (inspection.tlsValid === false) {
    riskFlags.push('TLS/SSL certificate validation failed or is untrusted.');
    riskScore += 25;
  }

  if (inspection.redirectChain.length > 0) {
    riskFlags.push(`Redirects across ${inspection.redirectChain.length} hop(s) before final destination.`);
    riskScore += 10;
  }

  const parsedUrl = new URL(inspection.normalizedUrl);
  if (parsedUrl.username || parsedUrl.password) {
    riskFlags.push('URL contains embedded userinfo (@) credentials—often used to disguise the real host.');
    riskScore += 40;
  }

  const lureKeywords = ['verify', 'refund', 'kyc', 'unlock', 'suspend', 'urgent', 'claim-prize', 'hold'];
  if (
    !lookalike.isOfficialDomain &&
    lureKeywords.some((kw) => inspection.domain.includes(kw) || parsedUrl.pathname.toLowerCase().includes(kw))
  ) {
    riskFlags.push('URL path or domain contains high-pressure verification/refund lure keywords.');
    riskScore += 15;
  }

  if (safeBrowsing.flagged) {
    riskFlags.push(`Google Safe Browsing flagged threats: ${safeBrowsing.threatTypes.join(', ')}`);
    riskScore += 60;
  }

  const clampedScore = Math.min(100, riskScore);
  const reputationVerdict =
    clampedScore >= 70
      ? 'malicious'
      : clampedScore >= 30
        ? 'suspicious'
        : lookalike.isOfficialDomain
          ? 'clean'
          : 'unknown';

  const findings = urlFindingsSchema.parse({
    ...inspection,
    lookalikeBrand: lookalike.matchedBrand,
    lookalikeReason: lookalike.reason,
    suspiciousTld: lookalike.suspiciousTld,
    reputationVerdict,
    riskFlags,
    riskScore: clampedScore,
  });

  return {
    domain: inspection.domain,
    isSuspicious: clampedScore >= 30 || lookalike.isLookalike || safeBrowsing.flagged,
    findings,
  };
}
