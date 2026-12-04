export interface Page<T> {
  readonly items: readonly T[];
  readonly total: number;
  readonly offset: number;
  readonly nextOffset: number | null;
}

export interface PageRequest {
  readonly limit: number;
  readonly offset: number;
}

export function toPage<T>(rows: readonly T[], { limit, offset }: PageRequest): Page<T> {
  const items = rows.slice(offset, offset + limit);
  const end = offset + items.length;
  return { items, total: rows.length, offset, nextOffset: end < rows.length ? end : null };
}
