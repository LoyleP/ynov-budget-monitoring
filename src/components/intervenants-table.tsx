"use client";

import { useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { CircleAlert, GripVertical, MoreHorizontal, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { FAILED, safe } from "@/lib/guard";

const ok = (r: number | typeof FAILED) => (r === FAILED ? undefined : r);
import { EditableNumber } from "@/components/editable-number";
import { EditableText } from "@/components/editable-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { applyIntervenantAction } from "@/lib/optimistic";
import type { Intervenant } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { fr } from "@/messages/fr";

const eur = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

export function IntervenantsTable({ items: serverItems, id, category }: { items: Intervenant[]; id: string; category: "prestataire" | "contractuel" }) {
  const [items, apply] = useOptimistic(serverItems, applyIntervenantAction);
  const temp = useRef(0);
  const pending = useRef(new Map<number, Promise<number | undefined>>());
  const [keys, setKeys] = useState<Map<number, number>>(new Map());
  const rid = async (rowId: number) => (rowId < 0 ? ((await pending.current.get(rowId)) ?? rowId) : rowId);
  const [q, setQ] = useState("");
  const [dragId, setDragId] = useState<number | null>(null);
  const [over, setOver] = useState<{ id: number; zone: "before" | "after" } | null>(null);
  const [newId, setNewId] = useState<number | null>(null);
  const [, start] = useTransition();
  const canDrag = q.trim() === "";

  const remove = (i: Intervenant) =>
    start(async () => {
      apply({ type: "delete", id: i.id });
      const deleted = await safe.deleteIntervenant(await rid(i.id));
      if (deleted !== FAILED) toast(fr.rows.deleted, { action: { label: fr.common.undo, onClick: () => deleted && start(async () => void (await safe.restoreIntervenant(deleted))) } });
    });

  const drop = (targetId: number, zone: "before" | "after") => {
    if (dragId === null || dragId === targetId) return;
    const rest = items.filter((x) => x.id !== dragId);
    const at = rest.findIndex((x) => x.id === targetId);
    const index = zone === "before" ? at : at + 1;
    start(async () => {
      apply({ type: "move", id: dragId, index });
      await safe.moveIntervenant(await rid(dragId), index);
    });
  };
  const addAt = (index: number) => {
    const tempId = --temp.current;
    setNewId(tempId);
    start(async () => {
      apply({ type: "add", tempId, category, name: fr.intervenants.newName, index });
      const p = safe.addIntervenant(fr.intervenants.newName, null, null, index, category).then(ok);
      pending.current.set(tempId, p);
      const realId = await p;
      if (realId !== undefined) setKeys((k) => new Map(k).set(realId, tempId));
    });
  };
  const insertZone = (index: number, where: "before" | "after") => (
    <button
      type="button"
      aria-label={fr.intervenants.addHere}
      title={fr.intervenants.addHere}
      onClick={() => addAt(index)}
      className={cn("group/ins absolute inset-x-0 z-[5] flex h-4 cursor-pointer items-center", where === "before" ? "-top-2" : "-bottom-2")}
    >
      <span className="pointer-events-none absolute inset-x-1 top-1/2 h-px bg-primary opacity-0 transition-opacity group-hover/ins:opacity-100" />
      <span className="pointer-events-none absolute left-0 top-1/2 flex size-4 -translate-y-1/2 items-center justify-center rounded-full bg-primary text-primary-foreground opacity-0 transition-opacity group-hover/ins:opacity-100">
        <Plus className="size-3" />
      </span>
    </button>
  );
  const dupes = useMemo(() => {
    const c = new Map<string, number>();
    items.forEach((i) => c.set(norm(i.name), (c.get(norm(i.name)) ?? 0) + 1));
    return c;
  }, [items]);
  const shown = items.filter((i) => norm(i.name).includes(norm(q)));

  return (
    <div>
      <div className="sticky top-12 z-20 -mx-4 flex items-center justify-between gap-3 bg-background px-4 py-2 sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10"><div className="relative w-full max-w-xs">
        <Search className="pointer-events-none absolute left-2.5 top-2 size-4 text-muted-foreground" />
        <Input id={`${id}-search`} aria-label={fr.common.search} placeholder={fr.common.search} value={q} onChange={(e) => setQ(e.target.value)} className="pl-8" />
      </div>{items.length === 0 && (
        <Button id="intervenants-add-open" type="button" size="sm" onClick={() => addAt(0)}><Plus />{fr.intervenants.add.button}</Button>
      )}</div>
      <div className="[--table-head-top:6rem]">
        <Table id={`${id}-table`}>
          <TableHeader>
            <TableRow>
              <TableHead>{fr.intervenants.name}</TableHead>
              <TableHead className="text-right">{fr.intervenants.rate}</TableHead>
              <TableHead className="text-right">{fr.intervenants.hours}</TableHead>
              <TableHead className="text-right">{fr.intervenants.cost}</TableHead>
              <TableHead className="text-right" title={fr.intervenants.altRateHint}>{fr.intervenants.altRate}</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((i, idx) => (
              <TableRow
                key={keys.get(i.id) ?? i.id}
                id={`${id}-row-${i.id}`}
                onMouseDown={(e) => {
                  if (canDrag) e.currentTarget.draggable = !(e.target as HTMLElement).closest("input,textarea");
                }}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", String(i.id));
                  e.dataTransfer.setDragImage(e.currentTarget, 0, 0);
                  setDragId(i.id);
                }}
                onDragEnd={() => (setDragId(null), setOver(null))}
                className={cn(
                  "group/row",
                  canDrag && "cursor-grab",
                  dragId === i.id && "opacity-40",
                  over?.id === i.id && over.zone === "before" && "[&>td]:shadow-[inset_0_2px_0_var(--primary)]",
                  over?.id === i.id && over.zone === "after" && "[&>td]:shadow-[inset_0_-2px_0_var(--primary)]",
                )}
                onDragOver={(e) => {
                  if (dragId === null || dragId === i.id) return;
                  e.preventDefault();
                  const r = e.currentTarget.getBoundingClientRect();
                  const zone = e.clientY - r.top < r.height / 2 ? "before" : "after";
                  if (over?.id !== i.id || over.zone !== zone) setOver({ id: i.id, zone });
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (over) drop(over.id, over.zone);
                  setOver(null);
                  setDragId(null);
                }}
              >
                <TableCell className="relative font-medium">
                  {canDrag && idx === 0 && insertZone(0, "before")}
                  {canDrag && insertZone(idx + 1, "after")}
                    <span className="flex items-center gap-1">
                      {canDrag && (
                        <button
                          type="button"
                          aria-label={fr.rows.drag}
                          className="-ml-6 cursor-grab rounded text-muted-foreground opacity-0 transition-opacity group-hover/row:opacity-100 focus-visible:opacity-100"
                        >
                          <GripVertical className="size-4" />
                        </button>
                      )}
                      <EditableText id={`${id}-${i.id}-name`} value={i.name} label={`${fr.rows.rename} : ${i.name}`} autoEdit={newId === i.id} save={async (v) => safe.renameIntervenant(await rid(i.id), v)} />
                    </span>
                  {(dupes.get(norm(i.name)) ?? 0) > 1 && <Badge variant="outline" className="ml-2"><CircleAlert />{fr.intervenants.duplicate}</Badge>}
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-2">
                    {i.rate === null && <span className="text-xs text-muted-foreground">{i.rateNote ? fr.intervenants.quote : fr.intervenants.noRate}</span>}
                    <EditableNumber id={`${id}-${i.id}-rate`} label={`${fr.intervenants.rate} ${i.name}`} value={i.rate} save={async (v) => safe.updateIntervenant(await rid(i.id), "rate", v)} className="w-20" />
                  </div>
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end">
                    <EditableNumber id={`${id}-${i.id}-hours`} label={`${fr.intervenants.hours} ${i.name}`} value={i.hours} save={async (v) => safe.updateIntervenant(await rid(i.id), "hours", v)} className="w-20" />
                  </div>
                </TableCell>
                <TableCell className="text-right tabular-nums">{i.rate !== null && i.hours ? eur.format(i.rate * i.hours) : "–"}</TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">{i.altRate === null ? "" : eur.format(i.altRate)}</TableCell>
                <TableCell className="p-0 pr-1">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button id={`${id}-${i.id}-menu`} type="button" variant="ghost" size="icon-sm" className="opacity-0 transition-opacity group-hover/row:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100" aria-label={`${fr.rows.actions} : ${i.name}`}>
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem variant="destructive" onSelect={() => remove(i)}>{fr.rows.delete}</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
            {shown.length === 0 && (
              <TableRow><TableCell colSpan={6} className="py-6 text-center text-muted-foreground">{fr.intervenants.noResult}</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
