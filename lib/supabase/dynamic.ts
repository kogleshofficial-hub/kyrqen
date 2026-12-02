/**
 * Narrowly typed access for feature tables that are added in migrations before
 * the generated Supabase TypeScript snapshot is refreshed. Keep table names and
 * fields local to server-side routes; this is not an elevated client.
 */
export type DynamicResult = {
  data: unknown;
  error: { message: string; code?: string } | null;
  count?: number | null;
};

export type DynamicQuery = PromiseLike<DynamicResult> & {
  select(columns?: string, options?: Record<string, unknown>): DynamicQuery;
  insert(values: Record<string, unknown> | Array<Record<string, unknown>>): DynamicQuery;
  upsert(
    values: Record<string, unknown> | Array<Record<string, unknown>>,
    options?: { onConflict?: string; ignoreDuplicates?: boolean }
  ): DynamicQuery;
  update(values: Record<string, unknown>): DynamicQuery;
  delete(): DynamicQuery;
  eq(column: string, value: unknown): DynamicQuery;
  neq(column: string, value: unknown): DynamicQuery;
  in(column: string, values: readonly unknown[]): DynamicQuery;
  is(column: string, value: null | boolean): DynamicQuery;
  lte(column: string, value: unknown): DynamicQuery;
  gte(column: string, value: unknown): DynamicQuery;
  order(column: string, options?: { ascending?: boolean; nullsFirst?: boolean }): DynamicQuery;
  limit(count: number): DynamicQuery;
  maybeSingle(): DynamicQuery;
  single(): DynamicQuery;
};

export function dynamicTable(client: unknown, tableName: string): DynamicQuery {
  const typedClient = client as { from: (name: string) => DynamicQuery };
  return typedClient.from(tableName);
}

export async function dynamicRpc(
  client: unknown,
  functionName: string,
  args: Record<string, unknown>
): Promise<DynamicResult> {
  const typedClient = client as {
    rpc: (name: string, parameters: Record<string, unknown>) => PromiseLike<DynamicResult>;
  };
  return await typedClient.rpc(functionName, args);
}
