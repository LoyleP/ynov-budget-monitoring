import type { BudgetDetail, BudgetLine, Intervenant } from "@/lib/queries";

export type LineAction =
  | { type: "add"; tempId: number; parentId: number | null; label: string; index?: number }
  | { type: "delete"; id: number }
  | { type: "move"; id: number; parentId: number | null; index: number; tempId: number }
  | { type: "clearAmounts"; id: number }
  | { type: "rename"; id: number; label: string };

const isRow = (l: BudgetLine) => l.kind !== "info" && l.kind !== "target";

/** Puts `line` among the children of `parentId` at `index`, keeping the array order that the tree is built from. */
function place(lines: BudgetLine[], line: BudgetLine, parentId: number | null, index: number | undefined): BudgetLine[] {
  const rest = lines.filter((l) => l.id !== line.id);
  const sibs = rest.filter((l) => isRow(l) && l.parentId === parentId);
  const placed = { ...line, parentId };
  const at = index === undefined || index >= sibs.length ? -1 : rest.indexOf(sibs[Math.max(0, index)]);
  if (at >= 0) return [...rest.slice(0, at), placed, ...rest.slice(at)];
  const last = sibs.length ? rest.indexOf(sibs[sibs.length - 1]) : rest.length - 1;
  return [...rest.slice(0, last + 1), placed, ...rest.slice(last + 1)];
}

/** A leaf that is about to get its first child hands its amounts to a child, so no total changes. */
function withChildSlot(lines: BudgetLine[], parentId: number | null, tempId: number, label: string) {
  if (parentId === null) return { lines, forecast: null, spent: null, extra: null as BudgetLine | null };
  const parent = lines.find((l) => l.id === parentId);
  if (!parent || lines.some((l) => l.parentId === parentId)) return { lines, forecast: null, spent: null, extra: null };
  return {
    lines: lines.map((l) => (l.id === parentId ? { ...l, forecast: null, spent: null } : l)),
    forecast: parent.forecast,
    spent: parent.spent,
    extra: { id: tempId, label, kind: "amount", forecast: parent.forecast, spent: parent.spent, parentId } as BudgetLine,
  };
}

export function applyLineAction(lines: BudgetLine[], a: LineAction): BudgetLine[] {
  if (a.type === "add") {
    const slot = withChildSlot(lines, a.parentId, a.tempId, a.label);
    const line: BudgetLine = { id: a.tempId, label: a.label, kind: "amount", forecast: slot.forecast, spent: slot.spent, parentId: a.parentId };
    return place(slot.lines, line, a.parentId, a.index);
  }
  if (a.type === "delete") {
    const gone = new Set([a.id]);
    for (let grew = true; grew; ) {
      grew = false;
      for (const l of lines) if (l.parentId !== null && gone.has(l.parentId) && !gone.has(l.id)) {
          gone.add(l.id);
          grew = true;
        }
    }
    return lines.filter((l) => !gone.has(l.id));
  }
  if (a.type === "rename") return lines.map((l) => (l.id === a.id ? { ...l, label: a.label } : l));
  if (a.type === "clearAmounts") return lines.map((l) => (l.id === a.id ? { ...l, forecast: null, spent: null } : l));
  const moving = lines.find((l) => l.id === a.id);
  if (!moving) return lines;
  let base = lines;
  if (a.parentId !== null && !lines.some((l) => l.parentId === a.parentId)) {
    const p = lines.find((l) => l.id === a.parentId);
    if (p && (p.forecast !== null || p.spent !== null)) {
      base = lines.map((l) => (l.id === p.id ? { ...l, forecast: null, spent: null } : l));
      base = [...base, { id: a.tempId, label: "Non détaillé", kind: "amount", forecast: p.forecast, spent: p.spent, parentId: p.id }];
    }
  }
  return place(base, moving, a.parentId, a.index);
}

export type IntervenantAction =
  | { type: "add"; tempId: number; category: Intervenant["category"]; name: string; index: number }
  | { type: "delete"; id: number }
  | { type: "move"; id: number; index: number };

export function applyIntervenantAction(items: Intervenant[], a: IntervenantAction): Intervenant[] {
  if (a.type === "delete") return items.filter((i) => i.id !== a.id);
  if (a.type === "add") {
    const row: Intervenant = { id: a.tempId, category: a.category, name: a.name, rate: null, rateNote: null, altRate: null, hours: null };
    return [...items.slice(0, a.index), row, ...items.slice(a.index)];
  }
  const m = items.find((i) => i.id === a.id);
  if (!m) return items;
  const rest = items.filter((i) => i.id !== a.id);
  return [...rest.slice(0, a.index), m, ...rest.slice(a.index)];
}

export type DetailAction =
  | { type: "add"; tempId: number; lineId: number; label: string; index: number; forecast: number | null; spent: number | null }
  | { type: "delete"; id: number }
  | { type: "patch"; id: number; patch: Partial<Omit<BudgetDetail, "id" | "lineId">> };

export function applyDetailAction(details: BudgetDetail[], a: DetailAction): BudgetDetail[] {
  if (a.type === "delete") return details.filter((d) => d.id !== a.id);
  if (a.type === "patch") return details.map((d) => (d.id === a.id ? { ...d, ...a.patch } : d));
  const mine = details.filter((d) => d.lineId === a.lineId);
  const row: BudgetDetail = { id: a.tempId, lineId: a.lineId, label: a.label, forecast: a.forecast, spent: a.spent, date: null, note: "" };
  const at = a.index >= mine.length ? -1 : details.indexOf(mine[Math.max(0, a.index)]);
  return at >= 0 ? [...details.slice(0, at), row, ...details.slice(at)] : [...details, row];
}

/** Adding the first detail of a rubrique hands the rubrique's own amounts to it, so no total changes. */
export function seedFirstDetail(lines: BudgetLine[], details: BudgetDetail[], lineId: number): { forecast: number | null; spent: number | null } {
  const l = lines.find((x) => x.id === lineId);
  return details.some((d) => d.lineId === lineId) || !l ? { forecast: null, spent: null } : { forecast: l.forecast, spent: l.spent };
}
