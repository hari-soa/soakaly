import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSafeHttpClient, createSafeLookup, isPublicAddress } from '../../src/modules/ai/sources/safe_http_client.js';
import type { DnsResolver } from '../../src/modules/ai/sources/safe_http_client.js';

const PRIVATE_ADDRESSES = [
  '127.0.0.1',
  '10.1.2.3',
  '172.16.0.1',
  '192.168.1.1',
  '169.254.169.254',
  '100.64.0.1',
  '0.0.0.0',
  '::1',
  '::',
  'fe80::1',
  'fc00::1',
  '::ffff:127.0.0.1',
  '::ffff:10.0.0.1',
  '64:ff9b::7f00:1',
  'not an address',
];

const PUBLIC_ADDRESSES = ['8.8.8.8', '93.184.216.34', '2606:4700:4700::1111'];

let server: http.Server;
let baseUrl: string;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    if (req.url === '/page') {
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end('<p>hello</p>');
    } else if (req.url === '/redirect') {
      res.statusCode = 302;
      res.setHeader('location', '/page');
      res.end();
    } else if (req.url === '/loop') {
      res.statusCode = 302;
      res.setHeader('location', '/loop');
      res.end();
    } else if (req.url === '/big') {
      res.end(Buffer.alloc(4096, 'a'));
    } else if (req.url === '/slow') {
      setTimeout(() => res.end('late'), 1000);
    } else {
      res.statusCode = 404;
      res.end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

describe('isPublicAddress', () => {
  it.each(PRIVATE_ADDRESSES)('rejects %s', (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each(PUBLIC_ADDRESSES)('accepts %s', (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });
});

describe('createSafeLookup', () => {
  const resolverFor =
    (addresses: Array<{ address: string; family: number }>): DnsResolver =>
    (_hostname, _options, callback) =>
      callback(null, addresses);

  const run = (resolver: DnsResolver) =>
    new Promise<{ error: Error | null; address: unknown }>((resolve) => {
      createSafeLookup(isPublicAddress, resolver)('example.test', {}, (error, address) => resolve({ error, address }));
    });

  it('returns the first public address', async () => {
    const result = await run(resolverFor([{ address: '8.8.8.8', family: 4 }]));
    expect(result.error).toBeNull();
    expect(result.address).toBe('8.8.8.8');
  });

  it('rejects a host when any address is private', async () => {
    const result = await run(
      resolverFor([
        { address: '8.8.8.8', family: 4 },
        { address: '127.0.0.1', family: 4 },
      ]),
    );
    expect(result.error).not.toBeNull();
  });

  it('rejects a host without address', async () => {
    const result = await run(resolverFor([]));
    expect(result.error).not.toBeNull();
  });
});

describe('createSafeHttpClient', () => {
  const permissive = { addressPolicy: () => true, lookup: createSafeLookup(() => true), allowAnyPort: true };

  it('refuses private hosts by default', async () => {
    await expect(createSafeHttpClient().get(`${baseUrl}/page`)).rejects.toMatchObject({ status: 422 });
  });

  it('refuses ip literals that are private before any request', async () => {
    await expect(createSafeHttpClient().get('http://169.254.169.254/latest')).rejects.toMatchObject({ status: 422 });
  });

  it('refuses other schemes and ports', async () => {
    const client = createSafeHttpClient({ ...permissive, allowAnyPort: false });
    await expect(client.get('file:///etc/passwd')).rejects.toMatchObject({ status: 422 });
    await expect(client.get('http://example.test:8080/')).rejects.toMatchObject({ status: 422 });
    await expect(client.get('not a url')).rejects.toMatchObject({ status: 422 });
  });

  it('reads a page and follows redirects', async () => {
    const client = createSafeHttpClient(permissive);
    const response = await client.get(`${baseUrl}/redirect`);
    expect(response.status).toBe(200);
    expect(response.contentType).toContain('text/html');
    expect(response.body.toString()).toBe('<p>hello</p>');
    expect(response.finalUrl.pathname).toBe('/page');
  });

  it('stops redirect loops', async () => {
    const client = createSafeHttpClient(permissive);
    await expect(client.get(`${baseUrl}/loop`)).rejects.toMatchObject({ status: 422 });
  });

  it('rejects oversized bodies', async () => {
    const client = createSafeHttpClient({ ...permissive, maxBytes: 1024 });
    await expect(client.get(`${baseUrl}/big`)).rejects.toMatchObject({ status: 413 });
  });

  it('times out slow hosts', async () => {
    const client = createSafeHttpClient({ ...permissive, timeoutMs: 100 });
    await expect(client.get(`${baseUrl}/slow`)).rejects.toMatchObject({ status: 422 });
  });
});
