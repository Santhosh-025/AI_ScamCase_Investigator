import { KNOWN_BRANDS } from '@scamcase/shared';

export interface UpiAnalysisResult {
  vpa: string;
  handle: string;
  payeeName: string | null;
  amount: string | null;
  note: string | null;
  isPersonalHandlePattern: boolean;
  spoofsBrandDisplayName: boolean;
  suspiciousNoteKeywords: string[];
  riskFlags: string[];
  riskScore: number;
}

const CONSUMER_PSP_HANDLES = new Set([
  'okaxis',
  'okicici',
  'okhdfcbank',
  'oksbi',
  'ybl',
  'ibl',
  'axl',
  'paytm',
  'ptyes',
  'ptaxis',
  'pthdfc',
  'ptsbi',
  'upi',
  'apl',
  'fbl',
  'waaxis',
  'wahdfcbank',
  'waicici',
  'wasbi',
]);

const SCAM_NOTE_KEYWORDS = [
  'verification',
  'verify',
  'refund',
  'kyc',
  'unlock',
  'hold',
  'release',
  'processing fee',
  'deposit',
  'customs',
  'lottery',
  'prize',
];

export function analyzeUpiInput(
  rawInput: string,
  claimedBrands: string[] = []
): UpiAnalysisResult[] {
  const results: UpiAnalysisResult[] = [];
  const uriMatches = rawInput.match(/upi:\/\/pay\?[^\s]+/gi) ?? [];
  const seenVpas = new Set<string>();

  for (const uri of uriMatches) {
    try {
      const parsed = new URL(uri);
      const pa = parsed.searchParams.get('pa')?.trim();
      if (!pa || !pa.includes('@')) continue;
      seenVpas.add(pa.toLowerCase());

      results.push(
        evaluateSingleUpi({
          vpa: pa,
          payeeName: parsed.searchParams.get('pn'),
          amount: parsed.searchParams.get('am'),
          note: parsed.searchParams.get('tn'),
          claimedBrands,
        })
      );
    } catch {
      // Ignore malformed URI
    }
  }

  const bareVpaMatches = rawInput.match(/\b[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}\b/g) ?? [];
  for (const vpa of bareVpaMatches) {
    const lower = vpa.toLowerCase();
    const handle = lower.split('@')[1] ?? '';
    if (seenVpas.has(lower) || handle.includes('.')) continue;
    seenVpas.add(lower);
    results.push(
      evaluateSingleUpi({
        vpa,
        payeeName: null,
        amount: null,
        note: null,
        claimedBrands,
      })
    );
  }

  return results;
}

function evaluateSingleUpi(params: {
  vpa: string;
  payeeName: string | null;
  amount: string | null;
  note: string | null;
  claimedBrands: string[];
}): UpiAnalysisResult {
  const [localPart = '', handle = ''] = params.vpa.toLowerCase().split('@');
  const riskFlags: string[] = [];
  let riskScore = 0;

  const hasPersonalNameDigits = /^[a-z]+[._-][a-z]+\d*$/.test(localPart) || /^\d{10}$/.test(localPart);
  const isConsumerHandle = CONSUMER_PSP_HANDLES.has(handle);
  const isPersonalHandlePattern = isConsumerHandle && (hasPersonalNameDigits || !localPart.includes('merch'));

  // Check if payee display name or claimed brand is spoofed against personal VPA
  const allBrands = [
    ...params.claimedBrands,
    ...KNOWN_BRANDS.filter((b) =>
      (params.payeeName ?? '').toLowerCase().includes(b.brand.toLowerCase())
    ).map((b) => b.brand),
  ];
  const uniqueBrands = Array.from(new Set(allBrands));

  let spoofsBrandDisplayName = false;
  for (const brand of uniqueBrands) {
    const slug = brand.toLowerCase().replace(/\s+/g, '');
    const brandDef = KNOWN_BRANDS.find((b) => b.brand.toLowerCase() === brand.toLowerCase());
    const officialUpiHandles = brandDef?.officialUpiHandles ?? [];

    if (!localPart.includes(slug) && !officialUpiHandles.includes(handle)) {
      spoofsBrandDisplayName = true;
      riskFlags.push(
        `UPI ID "${params.vpa}" does not match an official ${brand} merchant VPA${
          params.payeeName ? ` despite display name "${params.payeeName}"` : ''
        }.`
      );
      riskScore += 50;
      break;
    }

    if (hasPersonalNameDigits) {
      spoofsBrandDisplayName = true;
      riskFlags.push(
        `UPI ID "${params.vpa}" follows a personal consumer pattern (name/number on @${handle}) rather than a verified corporate merchant account.`
      );
      riskScore += 45;
      break;
    }
  }

  if (isPersonalHandlePattern && riskFlags.length === 0 && uniqueBrands.length > 0) {
    riskFlags.push(`Personal consumer PSP handle (@${handle}) used for an alleged corporate/support payment.`);
    riskScore += 35;
  }

  const noteLower = (params.note ?? '').toLowerCase();
  const suspiciousNoteKeywords = SCAM_NOTE_KEYWORDS.filter((kw) => noteLower.includes(kw));
  if (suspiciousNoteKeywords.length > 0) {
    riskFlags.push(
      `Payment note mentions "${suspiciousNoteKeywords.join(', ')}"—legitimate refunds never require sending money to verify or unlock funds.`
    );
    riskScore += 40;
  }

  return {
    vpa: params.vpa,
    handle,
    payeeName: params.payeeName,
    amount: params.amount,
    note: params.note,
    isPersonalHandlePattern,
    spoofsBrandDisplayName,
    suspiciousNoteKeywords,
    riskFlags,
    riskScore: Math.min(100, riskScore),
  };
}
