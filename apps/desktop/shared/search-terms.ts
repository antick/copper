/** Terms used by both the SQLite prefix query and passage navigation. */
export function searchTerms(query: string) {
  return (query.match(/[\p{L}\p{M}\p{N}_-]+/gu) ?? []).filter((term) =>
    /[\p{L}\p{N}]/u.test(term),
  );
}
