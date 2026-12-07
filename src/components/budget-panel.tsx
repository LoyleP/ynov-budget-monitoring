"use client";

import { useState } from "react";
import { MoreHorizontal, Plus } from "lucide-react";
import { EditableNumber } from "@/components/editable-number";
import { EditableText } from "@/components/editable-text";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { BudgetDetail } from "@/lib/queries";
import type { BudgetNode } from "@/lib/stats";
import { formatK } from "@/lib/format";
import { cn } from "@/lib/utils";
import { fr } from "@/messages/fr";

type Field = "label" | "forecast" | "spent" | "date" | "note";

type Props = {
  node: BudgetNode | null;
  path: string[];
  details: BudgetDetail[];
  newDetailId: number | null;
  rowKeys: Map<number, number>;
  onClose: () => void;
  onRename: (label: string) => void;
  onAdd: () => void;
  onPatch: (id: number, field: Field, value: string | number | null) => Promise<unknown>;
  onDelete: (d: BudgetDetail) => void;
};

function DateCell({ value, label, save }: { value: string | null; label: string; save: (v: string | null) => void }) {
  const [text, setText] = useState(value ?? "");
  const [synced, setSynced] = useState(value);
  if (synced !== value) {
    setSynced(value);
    setText(value ?? "");
  }
  return (
    <Input
      type="date"
      aria-label={label}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        save(e.target.value || null);
      }}
      className="h-7 w-full px-1.5 text-xs"
    />
  );
}

export function BudgetPanel({ node, path, details, newDetailId, rowKeys, onClose, onRename, onAdd, onPatch, onDelete }: Props) {
  const p = fr.budget.panel;
  const pct = node && node.forecast ? Math.round(((node.spent ?? 0) / node.forecast) * 100) : null;
  const over = node !== null && node.remaining !== null && node.remaining < 0 && (node.forecast ?? 0) > 0;
  const sum = (f: "forecast" | "spent") => details.reduce((s, d) => s + (d[f] ?? 0), 0);

  return (
    <Dialog open={node !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        id="budget-panel"
        className="top-0 right-0 left-auto flex h-dvh max-w-none translate-x-0 translate-y-0 flex-col gap-6 overflow-y-auto rounded-none rounded-l-xl p-6 [--table-head-top:0px] sm:max-w-[44rem] data-open:slide-in-from-right data-open:zoom-in-100 data-closed:slide-out-to-right data-closed:zoom-out-100"
      >
        {node && (
          <>
            <div className="space-y-1 pr-8">
              {path.length > 0 && <p className="text-xs text-muted-foreground">{path.join(" / ")}</p>}
              <DialogTitle className="text-xl font-semibold">
                <EditableText id="budget-panel-name" value={node.label} label={`${fr.rows.rename} : ${node.label}`} save={onRename} className="text-xl" />
              </DialogTitle>
              <DialogDescription className="sr-only">{node.label}</DialogDescription>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <div><p className="text-xs text-muted-foreground">{fr.budget.forecast}</p><p className="text-lg font-semibold tabular-nums">{formatK(node.forecast)}</p></div>
                <div><p className="text-xs text-muted-foreground">{fr.budget.spent}</p><p className="text-lg font-semibold tabular-nums text-destructive">{formatK(node.spent)}</p></div>
                <div>
                  <p className="text-xs text-muted-foreground">{fr.budget.remaining}</p>
                  <p className={cn("text-lg font-semibold tabular-nums", over ? "text-destructive" : (node.remaining ?? 0) > 0 && "text-success-foreground")}>{formatK(over && node.remaining !== null ? Math.abs(node.remaining) : node.remaining)}</p>
                </div>
              </div>
              {pct !== null && (
                <div className="space-y-1">
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div className={cn("h-full rounded-full", over ? "bg-destructive" : "bg-primary")} style={{ width: `${Math.min(pct, 100)}%` }} />
                  </div>
                  <p className="text-xs text-muted-foreground">{pct} % {p.consumed}</p>
                </div>
              )}
            </div>

            {node.children.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-sm font-medium">{p.subRubriques}</h3>
                <Table id="budget-panel-children">
                  <TableHeader>
                    <TableRow>
                      <TableHead>{fr.budget.rubrique}</TableHead>
                      <TableHead className="w-28! text-right">{fr.budget.forecast}</TableHead>
                      <TableHead className="w-28! text-right">{fr.budget.spent}</TableHead>
                      <TableHead className="w-28! text-right">{fr.budget.remaining}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="[&_tr:last-child>td]:border-transparent">
                    {node.children.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="font-medium">{c.label}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatK(c.forecast)}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatK(c.spent)}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatK(c.remaining)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </section>
            )}

            <section className="space-y-2">
              <h3 className="text-sm font-medium">{p.details}</h3>
              <Table id="budget-panel-details">
                <TableHeader>
                  <TableRow>
                    <TableHead>{p.label}</TableHead>
                    <TableHead className="w-20! text-right">{fr.budget.forecast}</TableHead>
                    <TableHead className="w-20! text-right">{fr.budget.spent}</TableHead>
                    <TableHead className="w-28!">{p.date}</TableHead>
                    <TableHead className="w-24!">{p.note}</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {details.map((d) => (
                    <TableRow key={rowKeys.get(d.id) ?? d.id} id={`budget-detail-${d.id}`} className="group/row">
                      <TableCell>
                        <EditableText id={`budget-detail-${d.id}-label`} value={d.label} label={`${p.label} : ${d.label}`} placeholder={p.labelPlaceholder} autoEdit={newDetailId === d.id} allowEmpty save={(v) => onPatch(d.id, "label", v)} className="w-full" />
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end"><EditableNumber id={`budget-detail-${d.id}-forecast`} label={`${fr.budget.forecast} ${d.label}`} value={d.forecast} save={(v) => onPatch(d.id, "forecast", v)} className="w-16" /></div>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end"><EditableNumber id={`budget-detail-${d.id}-spent`} label={`${fr.budget.spent} ${d.label}`} value={d.spent} save={(v) => onPatch(d.id, "spent", v)} className="w-16" /></div>
                      </TableCell>
                      <TableCell><DateCell value={d.date} label={`${p.date} ${d.label}`} save={(v) => onPatch(d.id, "date", v)} /></TableCell>
                      <TableCell>
                        <EditableText id={`budget-detail-${d.id}-note`} value={d.note} label={`${p.note} : ${d.label}`} placeholder={p.notePlaceholder} allowEmpty save={(v) => onPatch(d.id, "note", v)} className="w-full truncate font-normal" />
                      </TableCell>
                      <TableCell className="p-0 pr-1">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button type="button" variant="ghost" size="icon-sm" className="opacity-0 transition-opacity group-hover/row:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100" aria-label={`${fr.rows.actions} : ${d.label}`}>
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem variant="destructive" onSelect={() => onDelete(d)}>{fr.rows.delete}</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                  {details.length === 0 && (
                    <TableRow><TableCell colSpan={6} className="py-6 text-center text-muted-foreground">{p.empty}</TableCell></TableRow>
                  )}
                  {details.length > 0 && (
                    <TableRow data-total className="font-semibold hover:bg-transparent [&>td]:bg-[color-mix(in_oklch,var(--background),var(--muted)_50%)] [&>td:first-child]:rounded-bl-xl [&>td:last-child]:rounded-br-xl">
                      <TableCell>{p.total}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatK(sum("forecast"))}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatK(sum("spent"))}</TableCell>
                      <TableCell /><TableCell /><TableCell />
                    </TableRow>
                  )}
                </TableBody>
              </Table>
              <Button id="budget-detail-add" type="button" variant="ghost" size="sm" onClick={onAdd}>
                <Plus />{p.add}
              </Button>
            </section>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
