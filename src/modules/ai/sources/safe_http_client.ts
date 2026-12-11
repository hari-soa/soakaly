import { lookup as dnsLookup } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';
import type { LookupFunction } from 'node:net';
import { AppError, payloadTooLarge, unprocessable } from '../../../shared/errors/app_error.js';

const MAX_REDIRECTS = 3;
const REQUEST_TIMEOUT_MS = 10000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const USER_AGENT = 'SoakalyRecipeReader/1.0';
const ALLOWED_PORTS = new Set(['', '80', '443']);

const BLOCKED_ADDRESSES = new BlockList();

const BLOCKED_IPV4_RANGES: Array<[string, number]> = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
];

const BLOCKED_IPV6_RANGES: Array<[string, number]> = [
  ['::', 128],
  ['::1', 128],
  ['64:ff9b::', 96],
  ['100::', 64],
  ['2001:db8::', 32],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
];

BLOCKED_IPV4_RANGES.forEach(([network, prefix]) => BLOCKED_ADDRESSES.addSubnet(network, prefix, 'ipv4'));
BLOCKED_IPV6_RANGES.forEach(([network, prefix]) => BLOCKED_ADDRESSES.addSubnet(network, prefix, 'ipv6'));

const stripBrackets = (host: string): string => host.replace(/^\[|\]$/g, '');

const extractMappedIpv4 = (address: string): string | null => {
  const lower = address.toLowerCase();
  const dotted = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) {
    return dotted[1] ?? null;
  }
  const hex = lower.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (hex) {
    const high = parseInt(hex[1] as string, 16);
    const low = parseInt(hex[2] as string, 16);
    return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
  }
  return null;
};

export const isPublicAddress = (rawAddress: string): boolean => {
  const address = stripBrackets(rawAddress);
  const version = isIP(address);
  if (version === 4) {
    return !BLOCKED_ADDRESSES.check(address, 'ipv4');
  }
  if (version === 6) {
    const mapped = extractMappedIpv4(address);
    return mapped ? isPublicAddress(mapped) : !BLOCKED_ADDRESSES.check(address, 'ipv6');
  }
  return false;
};

export type AddressPolicy = (address: string) => boolean;

export type DnsResolver = (
  hostname: string,
  options: { all: true; verbatim: true },
  callback: (error: NodeJS.ErrnoException | null, addresses: Array<{ address: string; family: number }>) => void,
) => void;

export const createSafeLookup =
  (policy: AddressPolicy = isPublicAddress, resolver: DnsResolver = dnsLookup as unknown as DnsResolver): LookupFunction =>
  (hostname, options, callback) => {
    resolver(hostname, { all: true, verbatim: true }, (error, addresses) => {
      if (error) {
        callback(error, '', 0);
        return;
      }
      if (addresses.length === 0 || addresses.some((entry) => !policy(entry.address))) {
        callback(new Error('The address of this host is not allowed'), '', 0);
        return;
      }
      if (options.all) {
        callback(null, addresses, undefined);
        return;
      }
      const [first] = addresses as [{ address: string; family: number }];
      callback(null, first.address, first.family);
    });
  };

export interface SafeResponse {
  status: number;
  contentType: string;
  body: Buffer;
  finalUrl: URL;
}

export interface SafeHttpClient {
  get: (rawUrl: string, headers?: Record<string, string>) => Promise<SafeResponse>;
}

export interface SafeHttpClientOptions {
  addressPolicy?: AddressPolicy;
  lookup?: LookupFunction;
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  allowAnyPort?: boolean;
}

interface RawResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}

const parseWebUrl = (rawUrl: string, allowAnyPort: boolean): URL => {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw unprocessable('The link is not a valid url');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw unprocessable('Only http and https links are supported');
  }
  if (!allowAnyPort && !ALLOWED_PORTS.has(url.port)) {
    throw unprocessable('This link uses a port that is not allowed');
  }
  return url;
};

export const createSafeHttpClient = ({
  addressPolicy = isPublicAddress,
  lookup = createSafeLookup(addressPolicy),
  timeoutMs = REQUEST_TIMEOUT_MS,
  maxBytes = MAX_RESPONSE_BYTES,
  maxRedirects = MAX_REDIRECTS,
  allowAnyPort = false,
}: SafeHttpClientOptions = {}): SafeHttpClient => {
  const requestOnce = (url: URL, headers: Record<string, string>) =>
    new Promise<RawResponse>((resolve, reject) => {
      const transport = url.protocol === 'https:' ? https : http;
      const request = transport.request(
        url,
        {
          method: 'GET',
          headers: { 'user-agent': USER_AGENT, 'accept-encoding': 'identity', ...headers },
          lookup,
          signal: AbortSignal.timeout(timeoutMs),
        },
        (response) => {
          const chunks: Buffer[] = [];
          let size = 0;
          response.on('data', (chunk: Buffer) => {
            size += chunk.length;
            if (size > maxBytes) {
              reject(payloadTooLarge('The page is too large to be read'));
              response.destroy();
              return;
            }
            chunks.push(chunk);
          });
          response.on('end', () => resolve({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(chunks) }));
          response.on('error', reject);
        },
      );
      request.on('error', reject);
      request.end();
    });

  const get: SafeHttpClient['get'] = async (rawUrl, headers = {}) => {
    let url = parseWebUrl(rawUrl, allowAnyPort);

    try {
      for (let hop = 0; hop <= maxRedirects; hop += 1) {
        const host = stripBrackets(url.hostname);
        if (isIP(host) !== 0 && !addressPolicy(host)) {
          throw unprocessable('The address of this host is not allowed');
        }

        const response = await requestOnce(url, headers);
        const location = response.headers.location;
        if (response.status >= 300 && response.status < 400 && location) {
          url = parseWebUrl(new URL(location, url).href, allowAnyPort);
          continue;
        }
        if (response.status < 200 || response.status >= 300) {
          throw unprocessable(`The page answered with status ${response.status}`);
        }
        return {
          status: response.status,
          contentType: String(response.headers['content-type'] ?? ''),
          body: response.body,
          finalUrl: url,
        };
      }
      throw unprocessable('The link redirects too many times');
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      throw unprocessable('The link could not be fetched');
    }
  };

  return { get };
};

export const decodeBody = (response: SafeResponse): string => {
  const charset = /charset=([^;\s]+)/i.exec(response.contentType)?.[1] ?? 'utf-8';
  try {
    return new TextDecoder(charset).decode(response.body);
  } catch {
    return new TextDecoder('utf-8').decode(response.body);
  }
};
