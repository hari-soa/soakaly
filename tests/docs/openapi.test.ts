import { describe, expect, it } from 'vitest';
import {
  collectReferences,
  listOperations,
  loadOpenApiDocument,
  resolveReference,
} from '../support/openapi_document.js';

const document = loadOpenApiDocument();
const operations = listOperations(document);

describe('openapi document', () => {
  it('declares openapi 3.1', () => {
    expect(document.openapi).toBe('3.1.0');
  });

  it('resolves every reference', () => {
    const unresolved = collectReferences(document).filter((reference) => resolveReference(document, reference) === undefined);

    expect(unresolved).toEqual([]);
  });

  it('gives a unique operation id to every operation', () => {
    const identifiers = operations.map(({ operation }) => operation.operationId);

    expect(identifiers.every(Boolean)).toBe(true);
    expect(new Set(identifiers).size).toBe(identifiers.length);
  });

  it('declares every path parameter of every route', () => {
    const missing = operations.flatMap(({ path, operation }) => {
      const placeholders = [...path.matchAll(/\{(\w+)\}/g)].map((match) => match[1]);
      const declared = (operation.parameters ?? []).map((parameter) => {
        const resolved = (parameter.$ref ? resolveReference(document, parameter.$ref) : parameter) as { name: string };
        return resolved.name;
      });
      return placeholders.filter((name) => !declared.includes(name as string)).map((name) => `${path} ${name}`);
    });

    expect(missing).toEqual([]);
  });

  it('documents at least one success response for every operation', () => {
    const withoutSuccess = operations
      .filter(({ operation }) => !Object.keys(operation.responses ?? {}).some((status) => status.startsWith('2')))
      .map(({ method, path }) => `${method} ${path}`);

    expect(withoutSuccess).toEqual([]);
  });
});
