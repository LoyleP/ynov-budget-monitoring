import type { BudgetLine, Intervenant } from "@/lib/queries";

export type BudgetNode = {
  id: number;
  label: string;
  parentId: number | null;
  depth: number;
  /** Own amounts, only meaningful on a leaf. */
  forecast: number | null;
  spent: number | null;
  remaining: number | null;
  children: BudgetNode[];
};

/**
 * Builds the rubrique tree (any depth). A row with children shows the sum of its children,
 * at every level; only leaf rows hold their own amounts.
 */
export function buildBudget(lines: BudgetLine[]) {
  const items = lines.filter((l) => l.kind !== "info" && l.kind !== "target");
  const byParent = new Map<number | null, BudgetLine[]>();
  for (const l of items) byParent.set(l.parentId, [...(byParent.get(l.parentId) ?? []), l]);

  const build = (parentId: number | null, depth: number): BudgetNode[] =>
    (byParent.get(parentId) ?? []).map((l) => {
      const children = build(l.id, depth + 1);
      const sum = (f: (c: BudgetNode) => number | null) => children.reduce((s, c) => s + (f(c) ?? 0), 0);
      const forecast = children.length ? sum((c) => c.forecast) : l.forecast;
      const spent = children.length ? sum((c) => c.spent) : l.spent;
      return {
        id: l.id,
        label: l.label,
        parentId: l.parentId,
        depth,
        forecast,
        spent,
        remaining: forecast === null ? null : forecast - (spent ?? 0),
        children,
      };
    });

  const tree = build(null, 0);
  const forecast = tree.reduce((s, r) => s + (r.forecast ?? 0), 0);
  const spent = tree.reduce((s, r) => s + (r.spent ?? 0), 0);
  const info = lines.filter((l) => l.kind === "info");
  return { tree, forecast, spent, remaining: forecast - spent, info };
}

/** Rows to display, skipping the children of collapsed nodes. */
export function visibleNodes(tree: BudgetNode[], collapsed: Set<number>): BudgetNode[] {
  return tree.flatMap((n) => [n, ...(collapsed.has(n.id) ? [] : visibleNodes(n.children, collapsed))]);
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function rateStats(list: Intervenant[]) {
  const rated = list.filter((i) => i.rate !== null);
  const withHours = rated.filter((i) => i.hours);
  const hours = withHours.reduce((s, i) => s + i.hours!, 0);
  const hoursTotal = list.reduce((s, i) => s + (i.hours ?? 0), 0);
  const cost = withHours.reduce((s, i) => s + i.rate! * i.hours!, 0);
  return {
    count: list.length,
    ratedCount: rated.length,
    simple: mean(rated.map((i) => i.rate!)),
    weighted: hours ? cost / hours : null,
    hours,
    hoursTotal,
    cost,
  };
}
