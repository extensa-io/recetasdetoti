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

/**
 * Expand an IPv6 address to its eight 16-bit groups, or null if it does not
 * parse. `net.isIP` has already vouched for the syntax by the time this runs.
 */
function ipv6Groups(addr: string): number[] | null {
  const [head, tail, ...rest] = addr.split('::');
  if (rest.length > 0) return null;

  const parse = (part: string) =>
    part === '' ? [] : part.split(':').map((group) => parseInt(group, 16));

  let groups: number[];
  if (tail === undefined) {
    groups = parse(head);
  } else {
    const left = parse(head);
    const right = parse(tail);
    const fill = 8 - left.length - right.length;
    if (fill < 0) return null;
    groups = [...left, ...Array(fill).fill(0), ...right];
  }

  return groups.length === 8 && groups.every((g) => Number.isInteger(g)) ? groups : null;
}

function isPrivateIPv6(ip: string): boolean {
  const addr = ip.toLowerCase();

  // IPv4-mapped / -embedded addresses: validate the embedded v4.
  //
  // The dotted-quad form is not enough. `new URL()` normalises
  // `[::ffff:127.0.0.1]` to `[::ffff:7f00:1]`, so a text match on
  // `127.0.0.1` never fires and the address used to read as public — a
  // straightforward way to reach loopback or link-local metadata. Decode the
  // low 32 bits instead, whichever notation the caller used.
  const groups = ipv6Groups(addr);
  if (groups) {
    const [a, b, c, d, e, f, g, h] = groups;
    const isV4Prefix =
      a === 0 && b === 0 && c === 0 && d === 0 && e === 0 && (f === 0 || f === 0xffff);
    // 64:ff9b::/96 is the well-known NAT64 prefix, which embeds a v4 address
    // the same way.
    const isNat64 = a === 0x64 && b === 0xff9b && c === 0 && d === 0 && e === 0 && f === 0;

    if ((isV4Prefix || isNat64) && !(g === 0 && h === 0 && f === 0)) {
      const embedded = [g >> 8, g & 0xff, h >> 8, h & 0xff].join('.');
      return isPrivateIPv4(embedded);
    }
  }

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
