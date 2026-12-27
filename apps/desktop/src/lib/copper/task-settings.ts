export const DEFAULT_ISSUE_ID_PREFIX = "ISSUE";
export const ISSUE_ID_PREFIX_PATTERN = /^(?:#|[A-Z][A-Z0-9]{0,7})$/;
const ISSUE_ID_PATTERN = /^(#(\d+)|([A-Z][A-Z0-9]{0,7})-(\d+))$/i;

export const ISSUE_COLUMN_IDS = [
  "id",
  "title",
  "status",
  "priority",
  "project",
  "labels",
  "planned",
  "due",
] as const;

export type IssueColumnId = (typeof ISSUE_COLUMN_IDS)[number];

export const ISSUE_COLUMN_WIDTHS: Record<IssueColumnId, number> = {
  id: 96,
  title: 320,
  status: 142,
  priority: 132,
  project: 150,
  labels: 180,
  planned: 132,
  due: 132,
};

export const ISSUE_COLUMN_MIN_WIDTH = 72;
export const ISSUE_COLUMN_MAX_WIDTH = 560;

export function normalizeIssueIdPrefix(value: unknown): string {
  const prefix = typeof value === "string" ? value.trim().toUpperCase() : "";
  return ISSUE_ID_PREFIX_PATTERN.test(prefix)
    ? prefix
    : DEFAULT_ISSUE_ID_PREFIX;
}

export function formatIssueId(prefix: string, sequence: number): string {
  const normalized = normalizeIssueIdPrefix(prefix);
  if (!Number.isSafeInteger(sequence) || sequence < 1) {
    throw new RangeError("Issue sequence must be a positive safe integer");
  }
  return normalized === "#" ? `#${sequence}` : `${normalized}-${sequence}`;
}

export function parseIssueIdentifier(
  value: unknown,
): { prefix: string; sequence: number } | undefined {
  if (typeof value !== "string") return undefined;
  const match = value.trim().match(ISSUE_ID_PATTERN);
  if (!match) return undefined;
  const prefix = match[2] ? "#" : match[3]?.toUpperCase();
  const sequence = Number(match[2] ?? match[4]);
  return prefix && Number.isSafeInteger(sequence)
    ? { prefix, sequence }
    : undefined;
}

export function normalizeOrderedIds(
  value: unknown,
  availableIds?: readonly string[],
): string[] {
  const available = availableIds ? new Set(availableIds) : undefined;
  const ids = Array.isArray(value) ? value : [];
  const normalized = [
    ...new Set(
      ids.filter(
        (id): id is string =>
          typeof id === "string" &&
          id.length > 0 &&
          available?.has(id) !== false,
      ),
    ),
  ];
  if (availableIds) {
    for (const id of availableIds)
      if (!normalized.includes(id)) normalized.push(id);
  }
  return normalized;
}

export function normalizeIssueColumnWidths(value: unknown) {
  const widths: Partial<Record<IssueColumnId, number>> = {};
  if (!value || typeof value !== "object" || Array.isArray(value))
    return widths;
  for (const id of ISSUE_COLUMN_IDS) {
    const width = Number((value as Record<string, unknown>)[id]);
    if (Number.isFinite(width)) {
      widths[id] = Math.min(
        ISSUE_COLUMN_MAX_WIDTH,
        Math.max(ISSUE_COLUMN_MIN_WIDTH, Math.round(width)),
      );
    }
  }
  return widths;
}

export const ISSUE_DUE_RULES = [
  "overdue",
  "today",
  "week",
  "fortnight",
  "none",
] as const;
export const ISSUE_PLANNED_RULES = ["today", "week", "none"] as const;
const PRIORITY_RULES = ["urgent", "high", "medium", "low", "none"] as const;

/** Filters beside the status and the words. Every one that is set must fit. */
export interface IssueRules {
  /** Only work that can be started now. */
  ready?: true;
  priorities?: (typeof PRIORITY_RULES)[number][];
  labels?: string[];
  /** Project ids. An empty text stands for no project. */
  projects?: string[];
  due?: (typeof ISSUE_DUE_RULES)[number];
  planned?: (typeof ISSUE_PLANNED_RULES)[number];
}

const STATUS_RULES = ["all", "active", "backlog", "done"] as const;
const GROUPS = ["none", "status", "priority", "project", "label"] as const;
const SORTS = ["rank", "updated", "priority", "planned", "due", "id"] as const;

/** Filters, order and grouping that the user keeps under a name. */
export interface IssueViewDefinition {
  id: string;
  name: string;
  status: (typeof STATUS_RULES)[number];
  rules: IssueRules;
  groupBy: (typeof GROUPS)[number];
  sort: (typeof SORTS)[number];
}

const oneOf = <T extends string>(options: readonly T[], value: unknown) =>
  options.find((option) => option === value);
const texts = (value: unknown) => [
  ...new Set(
    (Array.isArray(value) ? value : []).filter(
      (item): item is string => typeof item === "string",
    ),
  ),
];

export function normalizeIssueRules(value: unknown): IssueRules {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const raw = value as Record<string, unknown>;
  const priorities = texts(raw.priorities).flatMap(
    (item) => oneOf(PRIORITY_RULES, item) ?? [],
  );
  const labels = texts(raw.labels).filter(Boolean);
  const projects = texts(raw.projects);
  const due = oneOf(ISSUE_DUE_RULES, raw.due);
  const planned = oneOf(ISSUE_PLANNED_RULES, raw.planned);
  return {
    ...(raw.ready === true ? { ready: true } : {}),
    ...(priorities.length ? { priorities } : {}),
    ...(labels.length ? { labels } : {}),
    ...(projects.length ? { projects } : {}),
    ...(due ? { due } : {}),
    ...(planned ? { planned } : {}),
  };
}

export function normalizeIssueViews(value: unknown): IssueViewDefinition[] {
  const ids = new Set<string>();
  return (Array.isArray(value) ? value : []).flatMap((item: unknown) => {
    if (!item || typeof item !== "object") return [];
    const raw = item as Record<string, unknown>;
    const name = typeof raw.name === "string" ? raw.name.trim() : "";
    if (typeof raw.id !== "string" || !raw.id || !name || ids.has(raw.id))
      return [];
    ids.add(raw.id);
    return [
      {
        id: raw.id,
        name,
        status: oneOf(STATUS_RULES, raw.status) ?? "all",
        rules: normalizeIssueRules(raw.rules),
        groupBy: oneOf(GROUPS, raw.groupBy) ?? "none",
        sort: oneOf(SORTS, raw.sort) ?? "rank",
      },
    ];
  });
}
