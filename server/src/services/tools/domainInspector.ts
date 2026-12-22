import dns from 'node:dns/promises';
import net from 'node:net';
import tls from 'node:tls';
import { extractRegistrableDomain } from './brandTyposquatting';

export interface DomainInspectionResult {
  normalizedUrl: string;
  domain: string;
  isIpAddress: boolean;
  usesHttps: boolean;
  dnsResolved: boolean;
  ipAddresses: string[];
  mxRecords: string[];
  tlsValid: boolean | null;
  tlsIssuer: string | null;
  tlsExpiresAt: string | null;
  domainAgeDays: number | null;
  registrar: string | null;
  registrationDate: string | null;
  redirectChain: string[];
  httpStatus: number | null;
}

/**
 * Blocks SSRF probes against loopback, private RFC1918, link-local, or cloud metadata IPs.
 */
export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (
    normalized === 'localhost' ||
    normalized === '::1' ||
    normalized.startsWith('fe80:') ||
    normalized.startsWith('fc') ||
    normalized.startsWith('fd')
  ) {
    return true;
  }

  const ipv4Parts = normalized.split('.').map(Number);
  if (ipv4Parts.length === 4 && ipv4Parts.every((p) => !Number.isNaN(p))) {
    const [a, b] = ipv4Parts as [number, number, number, number];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function inspectTlsCertificate(
  hostname: string,
  port = 443
): Promise<{ tlsValid: boolean | null; tlsIssuer: string | null; tlsExpiresAt: string | null }> {
  return new Promise((resolve) => {
    const socket = tls.connect(
      {
        host: hostname,
        port,
        servername: hostname,
        rejectUnauthorized: false,
        timeout: 3500,
      },
      () => {
        try {
          const cert = socket.getPeerCertificate();
          const authorized = socket.authorized;
          const issuer =
            typeof cert?.issuer?.O === 'string'
              ? cert.issuer.O
              : typeof cert?.issuer?.CN === 'string'
                ? cert.issuer.CN
                : null;
          const validTo = cert?.valid_to ? new Date(cert.valid_to).toISOString() : null;
          socket.end();
          resolve({
            tlsValid: Boolean(cert && Object.keys(cert).length > 0 ? authorized : null),
            tlsIssuer: issuer,
            tlsExpiresAt: validTo,
          });
        } catch {
          socket.end();
          resolve({ tlsValid: null, tlsIssuer: null, tlsExpiresAt: null });
        }
      }
    );

    socket.on('error', () => {
      socket.destroy();
      resolve({ tlsValid: false, tlsIssuer: null, tlsExpiresAt: null });
    });

    socket.on('timeout', () => {
      socket.destroy();
      resolve({ tlsValid: null, tlsIssuer: null, tlsExpiresAt: null });
    });
  });
}

async function lookupRdapDomainAge(registrableDomain: string): Promise<{
  domainAgeDays: number | null;
  registrar: string | null;
  registrationDate: string | null;
}> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(`https://rdap.org/domain/${encodeURIComponent(registrableDomain)}`, {
      signal: controller.signal,
      headers: { Accept: 'application/rdap+json, application/json' },
    });
    if (!res.ok) {
      return { domainAgeDays: null, registrar: null, registrationDate: null };
    }

    const data = (await res.json()) as {
      events?: Array<{ eventAction?: string; eventDate?: string }>;
      entities?: Array<{
        roles?: string[];
        vcardArray?: [string, Array<[string, Record<string, unknown>, string, string]>];
      }>;
    };

    const regEvent = data.events?.find(
      (e) => e.eventAction === 'registration' && typeof e.eventDate === 'string'
    );
    let registrationDate: string | null = null;
    let domainAgeDays: number | null = null;

    if (regEvent?.eventDate) {
      const parsed = new Date(regEvent.eventDate);
      if (!Number.isNaN(parsed.getTime())) {
        registrationDate = parsed.toISOString();
        domainAgeDays = Math.max(
          0,
          Math.floor((Date.now() - parsed.getTime()) / (1000 * 60 * 60 * 24))
        );
      }
    }

    let registrar: string | null = null;
    const registrarEntity = data.entities?.find((e) => e.roles?.includes('registrar'));
    if (registrarEntity?.vcardArray?.[1]) {
      const fnEntry = registrarEntity.vcardArray[1].find((item) => item[0] === 'fn');
      if (fnEntry && typeof fnEntry[3] === 'string') {
        registrar = fnEntry[3];
      }
    }

    return { domainAgeDays, registrar, registrationDate };
  } catch {
    return { domainAgeDays: null, registrar: null, registrationDate: null };
  } finally {
    clearTimeout(timeout);
  }
}

async function traceRedirects(
  startUrl: string
): Promise<{ redirectChain: string[]; httpStatus: number | null }> {
  const chain: string[] = [];
  let current = startUrl;
  let lastStatus: number | null = null;

  for (let hop = 0; hop < 4; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const parsed = new URL(current);
      if (isPrivateOrReservedIp(parsed.hostname)) {
        break;
      }
      const res = await fetch(current, {
        method: 'HEAD',
        redirect: 'manual',
        signal: controller.signal,
      });
      lastStatus = res.status;
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location) break;
        const nextUrl = new URL(location, current).toString();
        chain.push(nextUrl);
        current = nextUrl;
      } else {
        break;
      }
    } catch {
      break;
    } finally {
      clearTimeout(timer);
    }
  }

  return { redirectChain: chain, httpStatus: lastStatus };
}

export async function inspectDomainAndUrl(
  rawUrl: string,
  options?: { skipNetworkProbes?: boolean }
): Promise<DomainInspectionResult> {
  const normalizedInput = /^https?:\/\//i.test(rawUrl.trim())
    ? rawUrl.trim()
    : `https://${rawUrl.trim()}`;

  const parsed = new URL(normalizedInput);
  const domain = parsed.hostname.toLowerCase();
  const isIpAddress = net.isIP(domain) !== 0;
  const usesHttps = parsed.protocol === 'https:';

  if (options?.skipNetworkProbes || isPrivateOrReservedIp(domain)) {
    return {
      normalizedUrl: parsed.toString(),
      domain,
      isIpAddress,
      usesHttps,
      dnsResolved: false,
      ipAddresses: [],
      mxRecords: [],
      tlsValid: null,
      tlsIssuer: null,
      tlsExpiresAt: null,
      domainAgeDays: null,
      registrar: null,
      registrationDate: null,
      redirectChain: [],
      httpStatus: null,
    };
  }

  const [v4, v6, mx] = await Promise.all([
    withTimeout(dns.resolve4(domain).catch(() => [] as string[]), 2500, [] as string[]),
    withTimeout(dns.resolve6(domain).catch(() => [] as string[]), 2500, [] as string[]),
    withTimeout(
      dns.resolveMx(domain).then((rows) => rows.map((r) => r.exchange)).catch(() => [] as string[]),
      2500,
      [] as string[]
    ),
  ]);

  const ipAddresses = [...v4, ...v6];
  const dnsResolved = ipAddresses.length > 0 && !ipAddresses.some(isPrivateOrReservedIp);

  const registrable = isIpAddress ? domain : extractRegistrableDomain(domain);

  const [tlsInfo, rdapInfo, httpTrace] = await Promise.all([
    dnsResolved && usesHttps
      ? inspectTlsCertificate(domain)
      : Promise.resolve({ tlsValid: null, tlsIssuer: null, tlsExpiresAt: null }),
    !isIpAddress
      ? lookupRdapDomainAge(registrable)
      : Promise.resolve({ domainAgeDays: null, registrar: null, registrationDate: null }),
    dnsResolved
      ? traceRedirects(parsed.toString())
      : Promise.resolve({ redirectChain: [], httpStatus: null }),
  ]);

  return {
    normalizedUrl: parsed.toString(),
    domain,
    isIpAddress,
    usesHttps,
    dnsResolved,
    ipAddresses,
    mxRecords: mx,
    tlsValid: tlsInfo.tlsValid,
    tlsIssuer: tlsInfo.tlsIssuer,
    tlsExpiresAt: tlsInfo.tlsExpiresAt,
    domainAgeDays: rdapInfo.domainAgeDays,
    registrar: rdapInfo.registrar,
    registrationDate: rdapInfo.registrationDate,
    redirectChain: httpTrace.redirectChain,
    httpStatus: httpTrace.httpStatus,
  };
}
