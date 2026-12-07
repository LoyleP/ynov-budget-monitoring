"use client";

import { useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { ChevronDown, ChevronRight, CircleAlert, GripVertical, MoreHorizontal, Plus } from "lucide-react";
import { toast } from "sonner";
import {
  addBudgetLine,
  deleteBudgetLine,
  moveBudgetLine,
  renameBudgetLine,
  restoreBudgetLines,
  updateBudgetForecast,
  updateBudgetSpent,
} from "@/app/actions";
import { EditableNumber } from "@/components/editable-number";
import { EditableText } from "@/components/editable-text";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatK, formatKCompact } from "@/lib/format";
import { applyLineAction } from "@/lib/optimistic";
import type { BudgetLine } from "@/lib/queries";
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

export function BudgetTree({ lines: serverLines }: { lines: BudgetLine[] }) {
  const [lines, apply] = useOptimistic(serverLines, applyLineAction);
  const { tree, ...totals } = useMemo(() => buildBudget(lines), [lines]);
  // Rows added optimistically get a temporary negative id; these keep the row (and its focus) stable once the real id arrives.
  const temp = useRef(0);
  const pending = useRef(new Map<number, Promise<number>>());
  const [keys, setKeys] = useState<Map<number, number>>(new Map());
  const rid = async (id: number) => (id < 0 ? ((await pending.current.get(id)) ?? id) : id);
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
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
  const rows = visibleNodes(tree, collapsed);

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
      const p = rid(parentId ?? 0).then((pid) => addBudgetLine(parentId === null ? null : pid, fr.rows.newRubrique, index));
      pending.current.set(tempId, p);
      const realId = await p;
      setKeys((k) => new Map(k).set(realId, tempId));
    });
  };
  const add = (parent: BudgetNode | null, index?: number) => create(parent?.id ?? null, index);

  const remove = (n: BudgetNode) =>
    start(async () => {
      apply({ type: "delete", id: n.id });
      const deleted = await deleteBudgetLine(await rid(n.id));
      toast(fr.rows.deleted, { action: { label: fr.common.undo, onClick: () => start(async () => void (await restoreBudgetLines(deleted))) } });
    });

  const move = (id: number, parentId: number | null, index: number) => {
    if (parentId !== null) expand(parentId);
    const tempId = --temp.current;
    start(async () => {
      apply({ type: "move", id, parentId, index, tempId });
      await moveBudgetLine(await rid(id), parentId === null ? null : await rid(parentId), index);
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

  const numberCell = (n: BudgetNode, field: "forecast" | "spent") =>
    n.children.length ? (
      <span className="pr-[11px] tabular-nums">{formatK(n[field])}</span>
    ) : (
      <div className="flex justify-end">
        <EditableNumber
          id={`budget-${n.id}-${field}`}
          label={`${field === "forecast" ? fr.budget.forecast : fr.budget.spent} ${n.label}`}
          value={n[field]}
          save={async (v) => (field === "forecast" ? updateBudgetForecast(await rid(n.id), v) : updateBudgetSpent(await rid(n.id), v))}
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
            const over_ = (n.forecast ?? 0) > 0 && n.remaining !== null && n.remaining < 0;
            const pct = n.forecast && n.spent !== null ? Math.round((n.spent / n.forecast) * 100) : null;
            const hover = over?.id === n.id ? over.zone : null;
            return (
              <TableRow
                key={keys.get(n.id) ?? n.id}
                id={`budget-row-${n.id}`}
                className={cn(
                  "group/row cursor-grab",
                  dragId === n.id && "opacity-40",
                  hover === "before" && "[&>td]:shadow-[inset_0_2px_0_var(--primary)]",
                  hover === "after" && "[&>td]:shadow-[inset_0_-2px_0_var(--primary)]",
                  hover === "inside" && "[&>td]:bg-primary/10",
                )}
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
                      aria-label={fr.rows.drag}
                      className="-ml-6 cursor-grab rounded text-muted-foreground opacity-0 transition-opacity group-hover/row:opacity-100 focus-visible:opacity-100"
                    >
                      <GripVertical className="size-4" />
                    </button>
                    {n.children.length ? (
                      <Button id={`budget-${n.id}-toggle`} type="button" variant="ghost" size="icon-xs" aria-label={collapsed.has(n.id) ? fr.rows.expand : fr.rows.collapse} aria-expanded={!collapsed.has(n.id)} onClick={() => toggle(n.id)}>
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
                      save={async (v) => renameBudgetLine(await rid(n.id), v)}
                    />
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
                <TableCell className="p-0 pr-1">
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
          <TableRow data-total className="font-semibold hover:bg-transparent [&>td]:bg-[color-mix(in_oklch,var(--background),var(--muted)_50%)] [&>td:first-child]:rounded-bl-xl [&>td:last-child]:rounded-br-xl">
            <TableCell>{fr.budget.total}</TableCell>
            <TableCell className="text-right tabular-nums">{formatKCompact(totals.forecast)}</TableCell>
            <TableCell className="text-right tabular-nums text-destructive">{formatKCompact(totals.spent)}</TableCell>
            <TableCell className={cn("text-right tabular-nums", totals.remaining > 0 && "text-success-foreground")}>{formatKCompact(totals.remaining)}</TableCell>
            <TableCell />
            <TableCell />
          </TableRow>
        </TableBody>
      </Table>
      {rows.length === 0 && (
        <Button id="budget-add-root" type="button" variant="ghost" size="sm" onClick={() => add(null)}>
          <Plus />{fr.rows.addRoot}
        </Button>
      )}
    </div>
  );
}
