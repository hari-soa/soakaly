import { describe, expect, it } from 'vitest';
import { buildPageText, extractReadableText, extractStructuredRecipes, readWebPage } from '../../src/modules/ai/sources/web_page_reader.js';
import type { SafeHttpClient } from '../../src/modules/ai/sources/safe_http_client.js';

const RECIPE_JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'Recipe',
  name: 'Crepes',
  recipeIngredient: ['250 g flour', '3 eggs'],
};

const PAGE = `<html><head><title>Crepes recipe</title>
<script type="application/ld+json">${JSON.stringify(RECIPE_JSON_LD)}</script></head>
<body><nav>Menu Home Contact</nav><main><h1>Crepes</h1><p>Mix the flour with the eggs and the milk, then cook in a pan.</p></main><footer>Copyright</footer></body></html>`;

const clientReturning = (contentType: string, body: string): SafeHttpClient => ({
  get: async (url) => ({ status: 200, contentType, body: Buffer.from(body), finalUrl: new URL(url) }),
});

describe('extractStructuredRecipes', () => {
  it('finds a recipe node', () => {
    expect(extractStructuredRecipes(PAGE)).toEqual([RECIPE_JSON_LD]);
  });

  it('finds recipes inside a graph and arrays', () => {
    const html = `<script type="application/ld+json">${JSON.stringify({ '@graph': [{ '@type': 'WebSite' }, { '@type': ['Thing', 'Recipe'], name: 'Soup' }] })}</script>`;
    expect(extractStructuredRecipes(html)).toEqual([{ '@type': ['Thing', 'Recipe'], name: 'Soup' }]);
  });

  it('ignores invalid json', () => {
    expect(extractStructuredRecipes('<script type="application/ld+json">{oops</script>')).toEqual([]);
  });
});

describe('extractReadableText', () => {
  it('keeps the main content and drops page chrome', () => {
    const text = extractReadableText(PAGE);
    expect(text).toContain('Mix the flour');
    expect(text).not.toContain('Menu Home');
    expect(text).not.toContain('Copyright');
  });
});

describe('buildPageText', () => {
  it('combines structured data and text', () => {
    const text = buildPageText(PAGE);
    expect(text).toContain('Structured recipe data');
    expect(text).toContain('250 g flour');
    expect(text).toContain('Text of the page');
  });

  it('truncates very long pages', () => {
    const html = `<main>${'word '.repeat(20000)}</main>`;
    expect(buildPageText(html).length).toBeLessThanOrEqual(20000);
  });

  it('rejects empty pages', () => {
    expect(() => buildPageText('<html><body></body></html>')).toThrowError(/no readable content/);
  });
});

describe('readWebPage', () => {
  it('reads html pages', async () => {
    const text = await readWebPage(clientReturning('text/html; charset=utf-8', PAGE), 'https://example.test/crepes');
    expect(text).toContain('Crepes');
  });

  it('rejects other content types', async () => {
    await expect(readWebPage(clientReturning('application/pdf', 'x'), 'https://example.test/a.pdf')).rejects.toMatchObject({ status: 415 });
  });
});
