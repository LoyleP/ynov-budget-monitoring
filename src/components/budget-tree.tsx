"use client";

import { useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, CircleAlert, GripVertical, List, MoreHorizontal, Plus } from "lucide-react";
import { toast } from "sonner";
import { FAILED, safe } from "@/lib/guard";

const ok = (r: number | typeof FAILED) => (r === FAILED ? undefined : r);
import { BudgetPanel } from "@/components/budget-panel";
import { EditableNumber } from "@/components/editable-number";
import { EditableText } from "@/components/editable-text";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatK, formatKCompact } from "@/lib/format";
import { applyDetailAction, applyLineAction } from "@/lib/optimistic";
import type { BudgetDetail, BudgetLine } from "@/lib/queries";
import { buildBudget, visibleNodes, type BudgetNode } from "@/lib/stats";
import { cn } from "@/lib/utils";
import { fr } from "@/messages/fr";

const END = 1_000_000;
type Zone = "before" | "after" | "inside";

function Stat({ id, label, value, className }: { id: string; label: string; value: string; className?: string }) {
  return (
    <Card size="sm" id={id}>
      <CardContent>
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className={cn("mt-1 text-2xl font-semibold tabular-nums", className)}>{value}</p>
      </CardContent>
    </Card>
  );
}

export function BudgetTree({ lines: serverLines, details: serverDetails }: { lines: BudgetLine[]; details: BudgetDetail[] }) {
  const [lines, apply] = useOptimistic(serverLines, applyLineAction);
  const [details, applyDetail] = useOptimistic(serverDetails, applyDetailAction);
  const [openId, setOpenId] = useState<number | null>(null);
  const [newDetailId, setNewDetailId] = useState<number | null>(null);
  const [detailKeys, setDetailKeys] = useState<Map<number, number>>(new Map());
  const { tree, ...totals } = useMemo(() => buildBudget(lines, details), [lines, details]);
  // Rows added optimistically get a temporary negative id; these keep the row (and its focus) stable once the real id arrives.
  const temp = useRef(0);
  const pending = useRef(new Map<number, Promise<number | undefined>>());
  const [keys, setKeys] = useState<Map<number, number>>(new Map());
  const rid = async (id: number) => (id < 0 ? ((await pending.current.get(id)) ?? id) : id);
  const [collapsed, setCollapsedState] = useState<Set<number>>(new Set());
  const [onlyOver, setOnlyOver] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("budget-collapsed") ?? "[]") as number[];
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restoring a browser-only preference after hydration
      setCollapsedState(new Set(saved));
    } catch {}
  }, []);
  const setCollapsed = (update: (c: Set<number>) => Set<number>) =>
    setCollapsedState((c) => {
      const next = update(c);
      localStorage.setItem("budget-collapsed", JSON.stringify([...next]));
      return next;
    });
  const [newId, setNewId] = useState<number | null>(null);
  const [dragId, setDragId] = useState<number | null>(null);
  const [over, setOver] = useState<{ id: number; zone: Zone } | null>(null);
  const [, start] = useTransition();

  const byId = useMemo(() => {
    const m = new Map<number, BudgetNode>();
    const walk = (ns: BudgetNode[]) => ns.forEach((n) => (m.set(n.id, n), walk(n.children)));
    walk(tree);
    return m;
  }, [tree]);
  const siblings = (parentId: number | null) => (parentId === null ? tree : (byId.get(parentId)?.children ?? []));
  const isOver = (n: BudgetNode) => (n.forecast ?? 0) > 0 && n.remaining !== null && n.remaining < 0;
  const overIds = useMemo(() => {
    const ids = new Set<number>();
    const walk = (n: BudgetNode): boolean => {
      const childOver = n.children.map(walk).some(Boolean);
      const self = n.children.length === 0 && isOver(n);
      if (self || childOver) ids.add(n.id);
      return self || childOver;
    };
    tree.forEach(walk);
    return ids;
  }, [tree]);
  const parentIds = useMemo(() => [...byId.values()].filter((n) => n.children.length > 0).map((n) => n.id), [byId]);
  const allCollapsed = parentIds.length > 0 && parentIds.every((id) => collapsed.has(id));
  const detailCount = useMemo(() => {
    const m = new Map<number, number>();
    for (const d of details) m.set(d.lineId, (m.get(d.lineId) ?? 0) + 1);
    return m;
  }, [details]);
  const rows = onlyOver ? visibleNodes(tree, new Set()).filter((n) => overIds.has(n.id)) : visibleNodes(tree, collapsed);

  const expand = (id: number) => setCollapsed((c) => (c.has(id) ? new Set([...c].filter((x) => x !== id)) : c));
  const toggle = (id: number) => setCollapsed((c) => new Set(c.has(id) ? [...c].filter((x) => x !== id) : [...c, id]));
  const isInside = (id: number, ancestorId: number) => {
    for (let n = byId.get(id); n; n = n.parentId === null ? undefined : byId.get(n.parentId)) if (n.id === ancestorId) return true;
    return false;
  };

  const create = (parentId: number | null, index?: number) => {
    const tempId = --temp.current;
    if (parentId !== null) expand(parentId);
    setNewId(tempId);
    start(async () => {
      apply({ type: "add", tempId, parentId, label: fr.rows.newRubrique, index });
      const p = rid(parentId ?? 0).then((pid) => safe.addBudgetLine(parentId === null ? null : pid, fr.rows.newRubrique, index)).then(ok);
      pending.current.set(tempId, p);
      const realId = await p;
      if (realId !== undefined) setKeys((k) => new Map(k).set(realId, tempId));
    });
  };
  const add = (parent: BudgetNode | null, index?: number) => create(parent?.id ?? null, index);

  const remove = (n: BudgetNode) =>
    start(async () => {
      apply({ type: "delete", id: n.id });
      const deleted = await safe.deleteBudgetLine(await rid(n.id));
      if (deleted !== FAILED) toast(fr.rows.deleted, { action: { label: fr.common.undo, onClick: () => start(async () => void (await safe.restoreBudgetLines(deleted))) } });
    });

  const move = (id: number, parentId: number | null, index: number) => {
    if (parentId !== null) expand(parentId);
    const tempId = --temp.current;
    start(async () => {
      apply({ type: "move", id, parentId, index, tempId });
      await safe.moveBudgetLine(await rid(id), parentId === null ? null : await rid(parentId), index);
    });
  };

  const drop = (targetId: number, zone: Zone) => {
    if (dragId === null || dragId === targetId || isInside(targetId, dragId)) return;
    const target = byId.get(targetId)!;
    if (zone === "inside") return move(dragId, targetId, END);
    const sibs = siblings(target.parentId).filter((s) => s.id !== dragId);
    const i = sibs.findIndex((s) => s.id === targetId);
    move(dragId, target.parentId, zone === "before" ? i : i + 1);
  };

  const addNear = (n: BudgetNode, where: "before" | "after") => {
    const i = siblings(n.parentId).findIndex((s) => s.id === n.id);
    create(n.parentId, where === "before" ? i : i + 1);
  };
  const insertZone = (n: BudgetNode, where: "before" | "after") => (
    <button
      type="button"
      data-no-open
      aria-label={fr.rows.addHere}
      title={fr.rows.addHere}
      onClick={() => addNear(n, where)}
      className={cn("group/ins absolute inset-x-0 z-[5] flex h-4 cursor-pointer items-center", where === "before" ? "-top-2" : "-bottom-2")}
    >
      <span className="pointer-events-none absolute inset-x-1 top-1/2 h-px bg-primary opacity-0 transition-opacity group-hover/ins:opacity-100" />
      <span className="pointer-events-none absolute left-0 top-1/2 flex size-4 -translate-y-1/2 items-center justify-center rounded-full bg-primary text-primary-foreground opacity-0 transition-opacity group-hover/ins:opacity-100">
        <Plus className="size-3" />
      </span>
    </button>
  );

  const openNode = openId === null ? null : (byId.get(openId) ?? null);
  const pathOf = (n: BudgetNode) => {
    const out: string[] = [];
    for (let p = n.parentId === null ? undefined : byId.get(n.parentId); p; p = p.parentId === null ? undefined : byId.get(p.parentId)) out.unshift(p.label);
    return out;
  };
  const nodeDetails = useMemo(() => details.filter((d) => d.lineId === openId), [details, openId]);

  const rename = (id: number) => async (label: string) => {
    start(async () => {
      apply({ type: "rename", id, label });
      await safe.renameBudgetLine(await rid(id), label);
    });
  };

  const addDetail = () => {
    if (openId === null) return;
    const lineId = openId;
    const tempId = --temp.current;
    const first = !details.some((d) => d.lineId === lineId);
    const own = lines.find((l) => l.id === lineId);
    setNewDetailId(tempId);
    start(async () => {
      if (first) apply({ type: "clearAmounts", id: lineId });
      applyDetail({ type: "add", tempId, lineId, label: fr.budget.panel.newLine, index: nodeDetails.length, forecast: first ? (own?.forecast ?? null) : null, spent: first ? (own?.spent ?? null) : null });
      const p = rid(lineId).then((realLine) => safe.addBudgetDetail(realLine, fr.budget.panel.newLine)).then(ok);
      pending.current.set(tempId, p);
      const realId = await p;
      if (realId !== undefined) setDetailKeys((k) => new Map(k).set(realId, tempId));
    });
  };
  const patchDetail = (id: number, field: "label" | "forecast" | "spent" | "date" | "note", value: string | number | null) => {
    start(async () => {
      applyDetail({ type: "patch", id, patch: { [field]: value } });
      await safe.updateBudgetDetail(await rid(id), field, value);
    });
    return Promise.resolve();
  };
  const removeDetail = (d: BudgetDetail) =>
    start(async () => {
      applyDetail({ type: "delete", id: d.id });
      const deleted = await safe.deleteBudgetDetail(await rid(d.id));
      if (deleted !== FAILED) toast(fr.budget.panel.deleted, { action: { label: fr.common.undo, onClick: () => deleted && start(async () => void (await safe.restoreBudgetDetail(deleted))) } });
    });

  const numberCell = (n: BudgetNode, field: "forecast" | "spent") =>
    n.children.length || n.hasDetails ? (
      <span className="pr-[11px] tabular-nums">{formatK(n[field])}</span>
    ) : (
      <div className="flex justify-end">
        <EditableNumber
          id={`budget-${n.id}-${field}`}
          label={`${field === "forecast" ? fr.budget.forecast : fr.budget.spent} ${n.label}`}
          value={n[field]}
          save={async (v) => (field === "forecast" ? safe.updateBudgetForecast(await rid(n.id), v) : safe.updateBudgetSpent(await rid(n.id), v))}
        />
      </div>
    );

  return (
    <div className="space-y-2">
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Stat id="budget-stat-forecast" label={fr.budget.totalForecast} value={formatKCompact(totals.forecast)} />
        <Stat id="budget-stat-spent" label={fr.budget.totalSpent} value={formatKCompact(totals.spent)} className="text-destructive" />
        <Stat id="budget-stat-remaining" label={fr.budget.totalRemaining} value={formatKCompact(totals.remaining)} className="text-success-foreground" />
      </div>
      <div className="flex items-center justify-end gap-1">
        <Button id="budget-filter-over" type="button" variant={onlyOver ? "secondary" : "ghost"} size="sm" aria-pressed={onlyOver} onClick={() => setOnlyOver((v) => !v)}>
          <CircleAlert />{fr.budget.onlyOver}{overIds.size > 0 && <span className="tabular-nums text-muted-foreground">{[...overIds].filter((id) => byId.get(id)!.children.length === 0).length}</span>}
        </Button>
        <Button id="budget-toggle-all" type="button" variant="ghost" size="sm" disabled={parentIds.length === 0} onClick={() => setCollapsed(() => new Set(allCollapsed ? [] : parentIds))}>
          {allCollapsed ? <ChevronsUpDown /> : <ChevronsDownUp />}{allCollapsed ? fr.budget.expandAll : fr.budget.collapseAll}
        </Button>
      </div>
      <Table id="budget-table">
        <TableHeader>
          <TableRow>
            <TableHead>{fr.budget.rubrique}</TableHead>
            <TableHead className="text-right">{fr.budget.forecast} (K€)</TableHead>
            <TableHead className="text-right">{fr.budget.spent} (K€)</TableHead>
            <TableHead className="text-right">{fr.budget.remaining} (K€)</TableHead>
            <TableHead className="text-right">{fr.budget.consumed}</TableHead>
            <TableHead className="w-10" />
          </TableRow>
        </TableHeader>
        <TableBody className="[&_tr:nth-last-child(2)>td]:border-transparent">
          {rows.map((n) => {
            const over_ = isOver(n);
            const pct = n.forecast && n.spent !== null ? Math.round((n.spent / n.forecast) * 100) : null;
            const hover = over?.id === n.id ? over.zone : null;
            return (
              <TableRow
                key={keys.get(n.id) ?? n.id}
                id={`budget-row-${n.id}`}
                className={cn(
                  "group/row cursor-grab",
                  openId === n.id && "[&>td]:bg-accent/40",
                  over_ && openId !== n.id && "[&>td]:bg-destructive/5",
                  dragId === n.id && "opacity-40",
                  hover === "before" && "[&>td]:shadow-[inset_0_2px_0_var(--primary)]",
                  hover === "after" && "[&>td]:shadow-[inset_0_-2px_0_var(--primary)]",
                  hover === "inside" && "[&>td]:bg-primary/10",
                )}
                onClick={(e) => {
                  if (!(e.target as HTMLElement).closest("input,textarea,[data-no-open]")) setOpenId(n.id);
                }}
                onMouseDown={(e) => {
                  e.currentTarget.draggable = !(e.target as HTMLElement).closest("input,textarea");
                }}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", String(n.id));
                  e.dataTransfer.setDragImage(e.currentTarget, 0, 0);
                  setDragId(n.id);
                }}
                onDragEnd={() => (setDragId(null), setOver(null))}
                onDragOver={(e) => {
                  if (dragId === null || dragId === n.id || isInside(n.id, dragId)) return;
                  e.preventDefault();
                  const r = e.currentTarget.getBoundingClientRect();
                  const y = (e.clientY - r.top) / r.height;
                  const zone: Zone = y < 0.3 ? "before" : y > 0.7 ? "after" : "inside";
                  if (over?.id !== n.id || over.zone !== zone) setOver({ id: n.id, zone });
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (over) drop(over.id, over.zone);
                  setOver(null);
                  setDragId(null);
                }}
              >
                <TableCell className="relative">
                  {n.id === rows[0].id && insertZone(n, "before")}
                  {insertZone(n, "after")}
                  <div className="flex items-center gap-1" style={{ paddingLeft: n.depth * 20 }}>
                    <button
                      type="button"
                      data-no-open
                      aria-label={fr.rows.drag}
                      className="-ml-6 cursor-grab rounded text-muted-foreground opacity-0 transition-opacity group-hover/row:opacity-100 focus-visible:opacity-100"
                    >
                      <GripVertical className="size-4" />
                    </button>
                    {n.children.length ? (
                      <Button id={`budget-${n.id}-toggle`} data-no-open type="button" variant="ghost" size="icon-xs" aria-label={collapsed.has(n.id) ? fr.rows.expand : fr.rows.collapse} aria-expanded={!collapsed.has(n.id)} onClick={() => toggle(n.id)}>
                        {collapsed.has(n.id) ? <ChevronRight /> : <ChevronDown />}
                      </Button>
                    ) : (
                      <span className="size-6 shrink-0" />
                    )}
                    <EditableText
                      id={`budget-${n.id}-label`}
                      value={n.label}
                      label={`${fr.rows.rename} : ${n.label}`}
                      autoEdit={newId === n.id}
                      editOnClick={false}
                      save={rename(n.id)}
                    />
                    {(detailCount.get(n.id) ?? 0) > 0 && (
                      <span className="ml-1 inline-flex items-center gap-1 text-xs text-muted-foreground"><List className="size-3" />{fr.budget.detailLines(detailCount.get(n.id)!)}</span>
                    )}
                  </div>
                </TableCell>
                <TableCell className="text-right">{numberCell(n, "forecast")}</TableCell>
                <TableCell className="text-right">{numberCell(n, "spent")}</TableCell>
                <TableCell className={cn("text-right tabular-nums", over_ && "text-destructive", (n.remaining ?? 0) > 0 && "text-success-foreground")}>{formatK(over_ && n.remaining !== null ? Math.abs(n.remaining) : n.remaining)}</TableCell>
                <TableCell className="text-right">
                  {over_ ? (
                    <Badge variant="destructive"><CircleAlert />{fr.budget.over}</Badge>
                  ) : pct !== null ? (
                    <span className="text-sm tabular-nums text-muted-foreground">{pct} %</span>
                  ) : null}
                </TableCell>
                <TableCell className="p-0 pr-1" data-no-open>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button id={`budget-${n.id}-menu`} type="button" variant="ghost" size="icon-sm" className="opacity-0 transition-opacity group-hover/row:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100" aria-label={`${fr.rows.actions} : ${n.label}`}>
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => add(n)}>{fr.rows.addChild}</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem variant="destructive" onSelect={() => remove(n)}>{fr.rows.delete}</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            );
          })}
          <TableRow data-total className="font-semibold hover:bg-transparent [&>td]:sticky [&>td]:bottom-0 [&>td]:z-10 [&>td]:bg-[color-mix(in_oklch,var(--background),var(--muted)_50%)] [&>td:first-child]:rounded-bl-xl [&>td:last-child]:rounded-br-xl">
            <TableCell>{fr.budget.total}</TableCell>
            <TableCell className="text-right tabular-nums">{formatKCompact(totals.forecast)}</TableCell>
            <TableCell className="text-right tabular-nums text-destructive">{formatKCompact(totals.spent)}</TableCell>
            <TableCell className={cn("text-right tabular-nums", totals.remaining > 0 && "text-success-foreground")}>{formatKCompact(totals.remaining)}</TableCell>
            <TableCell />
            <TableCell />
          </TableRow>
        </TableBody>
      </Table>
      <BudgetPanel
        node={openNode}
        path={openNode ? pathOf(openNode) : []}
        details={nodeDetails}
        newDetailId={newDetailId}
        rowKeys={detailKeys}
        onClose={() => setOpenId(null)}
        onRename={(l) => openNode && rename(openNode.id)(l)}
        onAdd={addDetail}
        onPatch={patchDetail}
        onDelete={removeDetail}
      />
      {rows.length === 0 && (
        <Button id="budget-add-root" type="button" variant="ghost" size="sm" onClick={() => add(null)}>
          <Plus />{fr.rows.addRoot}
        </Button>
      )}
    </div>
  );
}
