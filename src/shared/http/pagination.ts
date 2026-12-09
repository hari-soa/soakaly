import { z } from 'zod';

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 50;

const PAGINATION_QUERY_SCHEMA = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
});

export interface PageRequest {
  page: number;
  limit: number;
  offset: number;
}

export interface Page<Item> {
  data: Item[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export const parsePageRequest = (query: unknown): PageRequest => {
  const { page, limit } = PAGINATION_QUERY_SCHEMA.parse(query);
  return { page, limit, offset: (page - 1) * limit };
};

export const buildPage = <Item>(data: Item[], total: number, request: PageRequest): Page<Item> => ({
  data,
  pagination: {
    page: request.page,
    limit: request.limit,
    total,
    totalPages: Math.ceil(total / request.limit),
  },
});
