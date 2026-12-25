// leyyo-define:value-form -- names of query parameters, which are camelCase
// leyyo-define:literal
const ITEMS = [
  'query',
  'limit',
  'offset',
  'sort',
  'fields',
  'actions',
  'pageToken',
  'count',
  'revision',
] as const;
/**
 * A system parameter: a name without a dot in the query of a list or a record route, which only
 * Leyyo gives a meaning (the leyyo rule `pag.1`): the search, the page, the sort, the fields of the
 * answer, its `_actions`, the page token of the next page (`pageToken`, AIP-158) and whether a list
 * is counted (`count=false`, `pag.7`), the revision of a write. A name with a dot is a filter. An application
 * never takes one as a query parameter of its own; the server refuses such a route at start.
 */
export type SystemParam = (typeof ITEMS)[number];
/** Every system parameter. */
export const SystemParamItems: readonly [SystemParam, ...SystemParam[]] = ITEMS;
