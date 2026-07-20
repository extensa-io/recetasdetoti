import dns from 'node:dns/promises';
import net from 'node:net';

/**
 * SSRF protection for server-side fetches of user-supplied URLs.
 *
 * Resolves the target hostname and rejects any request that points at a
 * private, loopback, link-local, or otherwise non-public address (including
 * the cloud metadata endpoint at 169.254.169.254). Redirects are followed
 * manually so every hop is re-validated.
 */

export class SsrfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SsrfError';
  }
}

/** Parse an IPv4 dotted-quad into a 32-bit unsigned integer. */
function ipv4ToInt(ip: string): number {
  return ip.split('.').reduce((acc, oct) => (acc << 8) + Number(oct), 0) >>> 0;
}

function isPrivateIPv4(ip: string): boolean {
  const n = ipv4ToInt(ip);
  const inRange = (base: string, bits: number) => {
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return (n & mask) === (ipv4ToInt(base) & mask);
  };
  return (
    inRange('0.0.0.0', 8) ||        // "this" network
    inRange('10.0.0.0', 8) ||       // private
    inRange('100.64.0.0', 10) ||    // carrier-grade NAT
    inRange('127.0.0.0', 8) ||      // loopback
    inRange('169.254.0.0', 16) ||   // link-local (incl. 169.254.169.254 metadata)
    inRange('172.16.0.0', 12) ||    // private
    inRange('192.0.0.0', 24) ||     // IETF protocol assignments
    inRange('192.0.2.0', 24) ||     // TEST-NET-1
    inRange('192.168.0.0', 16) ||   // private
    inRange('198.18.0.0', 15) ||    // benchmarking
    inRange('198.51.100.0', 24) ||  // TEST-NET-2
    inRange('203.0.113.0', 24) ||   // TEST-NET-3
    inRange('224.0.0.0', 4) ||      // multicast
    inRange('240.0.0.0', 4)         // reserved
  );
}

function isPrivateIPv6(ip: string): boolean {
  const addr = ip.toLowerCase();

  // IPv4-mapped / -embedded addresses: validate the embedded v4.
  const mapped = addr.match(/(?:::ffff:|::)((?:\d{1,3}\.){3}\d{1,3})$/);
  if (mapped) return isPrivateIPv4(mapped[1]);

  if (addr === '::1' || addr === '::') return true;   // loopback / unspecified
  if (addr.startsWith('fe80')) return true;           // link-local
  if (addr.startsWith('fc') || addr.startsWith('fd')) return true; // unique-local fc00::/7
  return false;
}

function isPrivateAddress(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) return isPrivateIPv4(ip);
  if (family === 6) return isPrivateIPv6(ip);
  return true; // unknown format → treat as unsafe
}

/**
 * Validate that a URL is safe to fetch: http(s) only, and every resolved IP
 * for its hostname is public. Throws SsrfError otherwise.
 */
export async function assertPublicUrl(rawUrl: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new SsrfError('Invalid URL format.');
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new SsrfError('Only http:// and https:// URLs are allowed.');
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, ''); // strip IPv6 brackets

  // Block obvious internal hostnames outright.
  const lowered = hostname.toLowerCase();
  if (
    lowered === 'localhost' ||
    lowered.endsWith('.localhost') ||
    lowered.endsWith('.local') ||
    lowered.endsWith('.internal')
  ) {
    throw new SsrfError('This URL points to an internal host.');
  }

  // If the host is a literal IP, check it directly; otherwise resolve DNS.
  let addresses: string[];
  if (net.isIP(hostname)) {
    addresses = [hostname];
  } else {
    try {
      const records = await dns.lookup(hostname, { all: true });
      addresses = records.map((r) => r.address);
    } catch {
      throw new SsrfError('Could not resolve the URL host.');
    }
  }

  if (addresses.length === 0 || addresses.some(isPrivateAddress)) {
    throw new SsrfError('This URL resolves to a non-public address.');
  }

  return url;
}

/**
 * Fetch a user-supplied URL with SSRF protection, following redirects
 * manually and re-validating each hop.
 */
export async function safeFetch(
  rawUrl: string,
  init: RequestInit & { timeoutMs?: number; maxRedirects?: number } = {}
): Promise<Response> {
  const { timeoutMs = 15000, maxRedirects = 5, ...requestInit } = init;
  let currentUrl = rawUrl;

  for (let redirects = 0; redirects <= maxRedirects; redirects++) {
    const validated = await assertPublicUrl(currentUrl);

    const response = await fetch(validated.toString(), {
      ...requestInit,
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });

    // Follow 3xx redirects manually so each target is re-validated.
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) return response;
      currentUrl = new URL(location, validated).toString();
      continue;
    }

    return response;
  }

  throw new SsrfError('Too many redirects.');
}
