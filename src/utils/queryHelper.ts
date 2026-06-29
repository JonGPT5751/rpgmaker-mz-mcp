// Shared name/id/all query-mode resolution used by all four tools.

export interface QueryParams {
  name?: string;
  id?: number;
  all?: boolean;
}

export interface QueryResult<T> {
  matches: Array<{ index: number; record: T }>;
  matchWarning?: string;
}

/**
 * Resolves a name/id/all query against a data array (index 0 is null).
 * - id: direct index lookup
 * - name: case-insensitive partial match; returns ALL matches with a warning
 *   when more than one matches (never errors on ambiguity)
 * - all: every non-null record
 * Throws if zero or more than one query mode is supplied, or id is missing.
 */
export function resolveQuery<T extends { name?: string }>(
  data: (T | null)[],
  params: QueryParams,
  label = "record",
): QueryResult<T> {
  const modes = [
    params.name !== undefined,
    params.id !== undefined,
    params.all === true,
  ].filter(Boolean).length;

  if (modes !== 1) {
    throw new Error(
      `Provide exactly one of: name, id, or all (got ${modes}).`,
    );
  }

  if (params.all) {
    const matches = data
      .map((record, index) => ({ index, record }))
      .filter((m): m is { index: number; record: T } => m.record != null);
    return { matches };
  }

  if (params.id !== undefined) {
    const record = data[params.id];
    if (record == null) {
      throw new Error(`No ${label} found with id ${params.id}.`);
    }
    return { matches: [{ index: params.id, record }] };
  }

  // name query — case-insensitive partial match, return all matches
  const needle = params.name!.toLowerCase();
  const matches = data
    .map((record, index) => ({ index, record }))
    .filter(
      (m): m is { index: number; record: T } =>
        m.record != null &&
        typeof m.record.name === "string" &&
        m.record.name.toLowerCase().includes(needle),
    );

  if (matches.length === 0) {
    throw new Error(`No ${label} found matching name "${params.name}".`);
  }

  const result: QueryResult<T> = { matches };
  if (matches.length > 1) {
    result.matchWarning =
      `${matches.length} ${label}s matched "${params.name}": ` +
      matches.map((m) => `[${m.index}] ${m.record.name}`).join(", ") +
      `. Returning all matches.`;
  }
  return result;
}
