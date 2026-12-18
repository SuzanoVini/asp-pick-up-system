/** The gym app's page sizes. A list this short or shorter shows no pagination bar. */
export const PAGE_SIZES = [50, 100, 200, 500, 1000] as const;

/** The page and page size an address asks for; anything unexpected falls back to page 1 of 50. */
export function pageFromParams(params: {
  page?: string | undefined;
  perPage?: string | undefined;
}) {
  const perPage = PAGE_SIZES.find((size) => String(size) === params.perPage) ?? PAGE_SIZES[0];
  const page = Math.max(1, Math.floor(Number(params.page)) || 1);
  return { page, perPage };
}
