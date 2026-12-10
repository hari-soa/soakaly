import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const OPENAPI_PATH = fileURLToPath(new URL('../../openapi.yml', import.meta.url));

export const HTTP_METHODS = ['get', 'put', 'post', 'delete', 'patch'] as const;

export type HttpMethod = (typeof HTTP_METHODS)[number];

export interface OpenApiOperation {
  operationId?: string;
  parameters?: Array<{ $ref?: string; name?: string; in?: string }>;
  responses?: Record<string, unknown>;
  security?: unknown[];
}

export interface OpenApiDocument {
  openapi: string;
  paths: Record<string, Partial<Record<HttpMethod, OpenApiOperation>>>;
  components: Record<string, Record<string, unknown>>;
}

export const loadOpenApiDocument = (): OpenApiDocument => parse(readFileSync(OPENAPI_PATH, 'utf8')) as OpenApiDocument;

export const listOperations = (document: OpenApiDocument): Array<{ method: HttpMethod; path: string; operation: OpenApiOperation }> =>
  Object.entries(document.paths).flatMap(([path, item]) =>
    HTTP_METHODS.flatMap((method) => {
      const operation = item[method];
      return operation ? [{ method, path, operation }] : [];
    }),
  );

export const collectReferences = (node: unknown): string[] => {
  if (Array.isArray(node)) {
    return node.flatMap(collectReferences);
  }
  if (typeof node === 'object' && node !== null) {
    return Object.entries(node).flatMap(([key, value]) =>
      key === '$ref' && typeof value === 'string' ? [value] : collectReferences(value),
    );
  }
  return [];
};

export const resolveReference = (document: OpenApiDocument, reference: string): unknown =>
  reference
    .replace(/^#\//, '')
    .split('/')
    .reduce<unknown>((current, segment) => (current as Record<string, unknown> | undefined)?.[segment], document);
