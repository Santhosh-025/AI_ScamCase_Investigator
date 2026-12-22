import { describe, expect, it } from 'vitest';
import { checkBrandTyposquatting } from '../services/tools/brandTyposquatting';
import { isPrivateOrReservedIp } from '../services/tools/domainInspector';
import { analyzeUpiInput } from '../services/tools/upiAnalyzer';
import { runFullUrlCheck } from '../services/tools/urlSafetyChecker';

describe('URL, Domain & UPI Verification Tools', () => {
  it('flags homoglyph lookalike domains impersonating Amazon', () => {
    const result = checkBrandTyposquatting('amaz0n-verify-pay.xyz', ['Amazon']);
    expect(result.isLookalike).toBe(true);
    expect(result.matchedBrand).toBe('Amazon');
    expect(result.suspiciousTld).toBe(true);
    expect(result.isOfficialDomain).toBe(false);
  });

  it('recognizes official brand domains as clean and non-lookalike', () => {
    const result = checkBrandTyposquatting('www.amazon.in', ['Amazon']);
    expect(result.isLookalike).toBe(false);
    expect(result.isOfficialDomain).toBe(true);
    expect(result.matchedBrand).toBe('Amazon');
  });

  it('blocks private, loopback, and cloud metadata IPs against SSRF', () => {
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.1.10')).toBe(true);
    expect(isPrivateOrReservedIp('10.0.0.5')).toBe(true);
    expect(isPrivateOrReservedIp('93.184.216.34')).toBe(false);
  });

  it('scores suspicious lookalike URLs accurately in runFullUrlCheck', async () => {
    const check = await runFullUrlCheck(
      'http://paypa1-account-verify.top/login',
      ['PayPal'],
      { skipNetworkProbes: true }
    );

    expect(check.isSuspicious).toBe(true);
    expect(check.findings.reputationVerdict).toBe('malicious');
    expect(check.findings.riskScore).toBeGreaterThanOrEqual(70);
    expect(check.findings.lookalikeBrand).toBe('PayPal');
  });

  it('flags personal UPI handles disguised under corporate payee names', () => {
    const upiUri =
      'upi://pay?pa=ramesh.kumar8421@okaxis&pn=AmazonRefundDesk&am=4999.00&tn=RefundVerificationFee';
    const results = analyzeUpiInput(upiUri, ['Amazon']);

    expect(results).toHaveLength(1);
    expect(results[0]!.vpa).toBe('ramesh.kumar8421@okaxis');
    expect(results[0]!.spoofsBrandDisplayName).toBe(true);
    expect(results[0]!.suspiciousNoteKeywords).toContain('verification');
    expect(results[0]!.riskScore).toBeGreaterThanOrEqual(80);
  });
});
