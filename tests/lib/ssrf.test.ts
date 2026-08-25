import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── hoisted mocks ──────────────────────────────────────────────────────────────

const mockLookup = vi.hoisted(() => vi.fn());

vi.mock('node:dns/promises', () => ({ default: { lookup: mockLookup } }));

import { assertPublicUrl, safeFetch, SsrfError } from '@/lib/ssrf';

// ── helpers ────────────────────────────────────────────────────────────────────

/** Point DNS at the given addresses for any hostname. */
const resolvesTo = (...addresses: string[]) =>
  mockLookup.mockResolvedValue(addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 })));

const rejects = (url: string) => expect(assertPublicUrl(url)).rejects.toThrow(SsrfError);

// ── assertPublicUrl ────────────────────────────────────────────────────────────

describe('assertPublicUrl', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolvesTo('93.184.216.34');
  });

  it('accepts a public https URL', async () => {
    const url = await assertPublicUrl('https://example.com/recipe');
    expect(url.hostname).toBe('example.com');
  });

  it('accepts a public http URL', async () => {
    await expect(assertPublicUrl('http://example.com')).resolves.toBeInstanceOf(URL);
  });

  it('rejects an unparseable URL', async () => {
    await rejects('not a url');
  });

  it.each(['file:///etc/passwd', 'ftp://example.com', 'gopher://example.com', 'data:text/html,x'])(
    'rejects the non-http protocol in %s',
    async (url) => {
      await rejects(url);
    }
  );

  // Blocked on the hostname, before DNS, so a resolver that answers for these
  // names cannot get a request through.
  it.each([
    'http://localhost/x',
    'http://foo.localhost/x',
    'http://printer.local/x',
    'http://db.internal/x',
    'http://LOCALHOST/x',
  ])('rejects the internal hostname in %s', async (url) => {
    await rejects(url);
    expect(mockLookup).not.toHaveBeenCalled();
  });

  it.each([
    ['this network', '0.0.0.0'],
    ['private 10/8', '10.1.2.3'],
    ['carrier-grade NAT', '100.64.0.1'],
    ['loopback', '127.0.0.1'],
    ['cloud metadata', '169.254.169.254'],
    ['private 172.16/12', '172.20.0.5'],
    ['IETF protocol assignments', '192.0.0.8'],
    ['TEST-NET-1', '192.0.2.1'],
    ['private 192.168/16', '192.168.1.1'],
    ['benchmarking', '198.19.0.1'],
    ['TEST-NET-2', '198.51.100.7'],
    ['TEST-NET-3', '203.0.113.7'],
    ['multicast', '224.0.0.1'],
    ['reserved', '250.1.2.3'],
  ])('rejects a literal %s address (%s)', async (_label, ip) => {
    await rejects(`http://${ip}/x`);
  });

  it.each([
    ['IPv6 loopback', '[::1]'],
    ['IPv6 unspecified', '[::]'],
    ['IPv6 link-local', '[fe80::1]'],
    ['IPv6 unique-local fc00::/7', '[fd00::1]'],
    ['IPv4-mapped loopback, dotted', '[::ffff:127.0.0.1]'],
    // `new URL()` normalises the dotted form to hex, so the hex form is the
    // one that actually reaches the check.
    ['IPv4-mapped loopback, hex', '[::ffff:7f00:1]'],
    ['IPv4-mapped link-local metadata', '[::ffff:169.254.169.254]'],
    ['IPv4-mapped private', '[::ffff:10.0.0.1]'],
    ['IPv4-compatible loopback', '[::7f00:1]'],
    ['NAT64-embedded loopback', '[64:ff9b::7f00:1]'],
  ])('rejects a literal %s address (%s)', async (_label, host) => {
    await rejects(`http://${host}/x`);
  });

  it('accepts a public literal IPv4 without resolving DNS', async () => {
    await expect(assertPublicUrl('http://93.184.216.34/x')).resolves.toBeInstanceOf(URL);
    expect(mockLookup).not.toHaveBeenCalled();
  });

  it('accepts a public literal IPv6', async () => {
    await expect(assertPublicUrl('http://[2606:2800:220:1::1]/x')).resolves.toBeInstanceOf(URL);
  });

  it('accepts an IPv4-mapped public address', async () => {
    await expect(assertPublicUrl('http://[::ffff:93.184.216.34]/x')).resolves.toBeInstanceOf(URL);
  });

  it('rejects when DNS resolution fails', async () => {
    mockLookup.mockRejectedValue(new Error('ENOTFOUND'));
    await rejects('http://nope.example/x');
  });

  it('rejects when DNS returns no records', async () => {
    mockLookup.mockResolvedValue([]);
    await rejects('http://empty.example/x');
  });

  // DNS rebinding: one public answer is not enough if another is internal.
  it('rejects when any resolved address is private', async () => {
    resolvesTo('93.184.216.34', '10.0.0.5');
    await rejects('http://rebind.example/x');
  });
});

// ── safeFetch ──────────────────────────────────────────────────────────────────

describe('safeFetch', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    resolvesTo('93.184.216.34');
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const ok = () => new Response('body', { status: 200 });
  const redirectTo = (location: string) =>
    new Response(null, { status: 302, headers: { location } });

  it('returns a non-redirect response and never lets fetch follow redirects itself', async () => {
    fetchMock.mockResolvedValue(ok());

    const response = await safeFetch('https://example.com/recipe');

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: 'manual' });
  });

  it('follows a redirect and re-validates the new target', async () => {
    fetchMock
      .mockResolvedValueOnce(redirectTo('https://elsewhere.example/final'))
      .mockResolvedValueOnce(ok());

    const response = await safeFetch('https://example.com/recipe');

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toBe('https://elsewhere.example/final');
  });

  it('resolves a relative Location against the current URL', async () => {
    fetchMock.mockResolvedValueOnce(redirectTo('/final')).mockResolvedValueOnce(ok());

    await safeFetch('https://example.com/a/b');

    expect(fetchMock.mock.calls[1][0]).toBe('https://example.com/final');
  });

  // The whole point of manual redirects: a public URL must not be able to
  // bounce the request to an internal address.
  it('rejects a redirect that points at a private address', async () => {
    fetchMock.mockResolvedValueOnce(redirectTo('http://169.254.169.254/latest/meta-data'));

    await expect(safeFetch('https://example.com/recipe')).rejects.toThrow(SsrfError);
  });

  it('returns the 3xx response when it carries no Location header', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 302 }));

    const response = await safeFetch('https://example.com/recipe');

    expect(response.status).toBe(302);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('gives up after maxRedirects hops', async () => {
    fetchMock.mockResolvedValue(redirectTo('https://example.com/loop'));

    await expect(safeFetch('https://example.com/start', { maxRedirects: 2 })).rejects.toThrow(
      'Too many redirects.'
    );
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('validates the first URL before fetching anything', async () => {
    await expect(safeFetch('http://localhost/x')).rejects.toThrow(SsrfError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
