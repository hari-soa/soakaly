import { randomBytes } from 'node:crypto';

const SHARE_TOKEN_BYTES = 18;
const SHARE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{24}$/;

export const generateShareToken = (): string => randomBytes(SHARE_TOKEN_BYTES).toString('base64url');

export const isShareToken = (value: string): boolean => SHARE_TOKEN_PATTERN.test(value);

export const buildShareUrl = (appUrl: string, token: string): string => `${appUrl}/s/${token}`;
