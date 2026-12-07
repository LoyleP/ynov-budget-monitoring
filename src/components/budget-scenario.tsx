"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatK, formatKCompact } from "@/lib/format";
import type { BudgetNode } from "@/lib/stats";
import { cn } from "@/lib/utils";
import { fr } from "@/messages/fr";

const num = (s: string | undefined) => {
  const t = (s ?? "").trim().replace(",", ".");
  const n = Number(t);
  return t === "" || !Number.isFinite(n) ? null : n;
};

type Sim = { node: BudgetNode; forecast: number; spent: number; remaining: number; gap: number; children: Sim[] };

export function BudgetScenario({ tree }: { tree: BudgetNode[] }) {
  const [v, setV] = useState<Record<string, string>>({});
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const t = fr.scenarios;

  // Leaf rows take the typed value (or the current one); every parent is the sum of its children.
  const sims = useMemo(() => {
    const sim = (n: BudgetNode): Sim => {
      const children = n.children.map(sim);
      const forecast = children.length ? children.reduce((s, c) => s + c.forecast, 0) : (num(v[`f${n.id}`]) ?? n.forecast ?? 0);
      const spent = children.length ? children.reduce((s, c) => s + c.spent, 0) : (num(v[`s${n.id}`]) ?? n.spent ?? 0);
      return { node: n, forecast, spent, remaining: forecast - spent, gap: forecast - spent - (n.remaining ?? 0), children };
    };
    return tree.map(sim);
  }, [tree, v]);

  const flat = (list: Sim[]): Sim[] => list.flatMap((s) => [s, ...(collapsed.has(s.node.id) ? [] : flat(s.children))]);
  const rows = flat(sims);
  const total = { forecast: 0, spent: 0, remaining: 0, gap: 0 };
  for (const s of sims) {
    total.forecast += s.forecast;
    total.spent += s.spent;
    total.remaining += s.remaining;
    total.gap += s.gap;
  }

  const tone = (n: number) => (Math.abs(n) < 0.005 ? "" : n > 0 ? "text-success-foreground" : "text-destructive");
  const gapTone = (n: number) => (Math.abs(n) < 0.005 ? "" : n > 0 ? "text-destructive" : "text-success-foreground");
  const signed = (n: number) => `${n > 0 ? "+" : ""}${formatK(n)}`;
  const toggle = (id: number) => setCollapsed((c) => new Set(c.has(id) ? [...c].filter((x) => x !== id) : [...c, id]));

  const cell = (key: string, current: number | null) => {
    const changed = key in v && (num(v[key]) ?? current ?? 0) !== (current ?? 0);
    return (
      <Input
        id={`scenario-budget-${key}`}
        inputMode="decimal"
        aria-label={key}
        value={v[key] ?? (current === null ? "" : String(current))}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setV({ ...v, [key]: e.target.value })}
        className={cn("h-7 w-24 text-right tabular-nums", changed && "text-primary")}
      />
    );
  };

  return (
    <div className="space-y-3">
      <Table id="scenario-budget-table">
        <TableHeader>
          <TableRow>
            <TableHead>{t.rubrique}</TableHead>
            <TableHead className="text-right">{t.forecast}</TableHead>
            <TableHead className="text-right">{t.spent}</TableHead>
            <TableHead className="text-right">{t.remainingSim}</TableHead>
            <TableHead className="text-right">{t.gap}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((s) => {
            const n = s.node;
            const parent = s.children.length > 0;
            return (
              <TableRow key={n.id}>
                <TableCell className="font-medium">
                  <div className="flex items-center gap-1" style={{ paddingLeft: n.depth * 20 }}>
                    {parent ? (
                      <Button type="button" variant="ghost" size="icon-xs" aria-label={collapsed.has(n.id) ? fr.rows.expand : fr.rows.collapse} aria-expanded={!collapsed.has(n.id)} onClick={() => toggle(n.id)}>
                        {collapsed.has(n.id) ? <ChevronRight /> : <ChevronDown />}
                      </Button>
                    ) : (
                      <span className="size-6 shrink-0" />
                    )}
                    {n.label}
                  </div>
                </TableCell>
                <TableCell className="text-right">
                  {parent ? <span className="pr-[11px] tabular-nums">{formatK(s.forecast)}</span> : <div className="flex justify-end">{cell(`f${n.id}`, n.forecast)}</div>}
                </TableCell>
                <TableCell className="text-right">
                  {parent ? <span className="pr-[11px] tabular-nums">{formatK(s.spent)}</span> : <div className="flex justify-end">{cell(`s${n.id}`, n.spent)}</div>}
                </TableCell>
                <TableCell className={cn("text-right tabular-nums", tone(s.remaining))}>{formatK(s.remaining < -0.005 ? Math.abs(s.remaining) : s.remaining)}</TableCell>
                <TableCell className={cn("text-right tabular-nums", gapTone(s.gap))}>{signed(s.gap)}</TableCell>
              </TableRow>
            );
          })}
          <TableRow data-total className="font-semibold hover:bg-transparent [&>td]:bg-[color-mix(in_oklch,var(--background),var(--muted)_50%)] [&>td:first-child]:rounded-bl-xl [&>td:last-child]:rounded-br-xl">
            <TableCell>{t.total}</TableCell>
            <TableCell className="text-right tabular-nums">{formatKCompact(total.forecast)}</TableCell>
            <TableCell className="text-right tabular-nums">{formatKCompact(total.spent)}</TableCell>
            <TableCell className={cn("text-right tabular-nums", tone(total.remaining))}>{formatKCompact(total.remaining < -0.005 ? Math.abs(total.remaining) : total.remaining)}</TableCell>
            <TableCell className={cn("text-right tabular-nums", gapTone(total.gap))}>{total.gap > 0 ? "+" : ""}{formatKCompact(total.gap)}</TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <Button id="scenario-budget-reset" variant="ghost" size="sm" onClick={() => setV({})}>{t.reset}</Button>
    </div>
  );
}
