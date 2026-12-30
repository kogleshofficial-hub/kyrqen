const SEARCH_TERM_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} ._/#-]{1,79}$/u;

/** Restrict filter grammar before embedding a term in a PostgREST .or expression. */
export function normalizeWorkspaceSearchTerm(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const term = value.trim();
  return term.length >= 2 && term.length <= 80 && SEARCH_TERM_PATTERN.test(term)
    ? term
    : null;
}

export function workspaceIlikePattern(term: string): string {
  return "%" + term.replace(/[%_\\]/g, "\\$&") + "%";
}
