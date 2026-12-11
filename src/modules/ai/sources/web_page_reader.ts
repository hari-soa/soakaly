import * as cheerio from 'cheerio';
import { unprocessable, unsupportedMediaType } from '../../../shared/errors/app_error.js';
import { decodeBody } from './safe_http_client.js';
import type { SafeHttpClient } from './safe_http_client.js';

const MAX_TEXT_LENGTH = 20000;
const MIN_USEFUL_TEXT_LENGTH = 40;
const NOISE_SELECTORS = 'script, style, noscript, nav, header, footer, aside, form, iframe, svg';
const READABLE_TYPES = ['text/html', 'application/xhtml+xml', 'text/plain'];

const isRecipeNode = (node: unknown): boolean => {
  const type = (node as { '@type'?: unknown } | null)?.['@type'];
  return Array.isArray(type) ? type.includes('Recipe') : type === 'Recipe';
};

const findRecipeNodes = (node: unknown): unknown[] => {
  if (Array.isArray(node)) {
    return node.flatMap(findRecipeNodes);
  }
  if (typeof node === 'object' && node !== null) {
    return isRecipeNode(node) ? [node] : findRecipeNodes((node as { '@graph'?: unknown })['@graph'] ?? []);
  }
  return [];
};

export const extractStructuredRecipes = (html: string): unknown[] => {
  const $ = cheerio.load(html);
  return $('script[type="application/ld+json"]')
    .toArray()
    .flatMap((element) => {
      try {
        return findRecipeNodes(JSON.parse($(element).text()));
      } catch {
        return [];
      }
    });
};

export const extractReadableText = (html: string): string => {
  const $ = cheerio.load(html);
  const title = $('title').first().text().trim();
  $(NOISE_SELECTORS).remove();
  const container = ['main', 'article', '[itemtype*="Recipe"]'].map((selector) => $(selector).first()).find((node) => node.length > 0) ?? $('body');
  const text = container.text().replace(/\s+/g, ' ').trim();
  return [title, text].filter(Boolean).join('\n\n');
};

export const buildPageText = (html: string): string => {
  const recipes = extractStructuredRecipes(html);
  const text = extractReadableText(html);
  const parts = [
    recipes.length > 0 ? `Structured recipe data from the page:\n${JSON.stringify(recipes[0])}` : '',
    text ? `Text of the page:\n${text}` : '',
  ].filter(Boolean);
  const combined = parts.join('\n\n').slice(0, MAX_TEXT_LENGTH);

  if (recipes.length === 0 && text.length < MIN_USEFUL_TEXT_LENGTH) {
    throw unprocessable('This page has no readable content');
  }
  return combined;
};

export const readWebPage = async (client: SafeHttpClient, url: string): Promise<string> => {
  const response = await client.get(url, { accept: 'text/html,application/xhtml+xml,text/plain;q=0.8' });
  if (!READABLE_TYPES.some((type) => response.contentType.toLowerCase().includes(type))) {
    throw unsupportedMediaType('This link does not point to a web page');
  }
  return buildPageText(decodeBody(response));
};
