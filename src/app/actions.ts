"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { sql } from "@/lib/db";
import { readSession, SESSION_COOKIE } from "@/lib/session";

async function requireSession(): Promise<string> {
  if (process.env.NODE_ENV === "development") return "local";
  const email = await readSession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!email) throw new Error("Non autorisé");
  return email;
}

/** Records a change for the history. Never blocks the change itself. */
async function logChange(actor: string, text: string) {
  try {
    await sql`insert into change_log (actor, text) values (${actor}, ${text})`;
  } catch {}
}

const show = (v: number | null | undefined) => (v === null || v === undefined ? "–" : String(Number(v)));

export type ChangeEntry = { id: number; at: string; actor: string; text: string };

export async function listChanges(): Promise<ChangeEntry[]> {
  await requireSession();
  try {
    const rows = await sql`select id, at, actor, text from change_log order by at desc, id desc limit 150`;
    return rows.map((r) => ({ id: r.id, at: new Date(r.at).toISOString(), actor: r.actor, text: r.text }));
  } catch {
    return [];
  }
}

export async function updateBudgetSpent(id: number, value: number | null) {
  const who = await requireSession();
  const [old] = await sql`select label, spent from budget_lines where id = ${id}`;
  await sql`update budget_lines set spent = ${value} where id = ${id}`;
  await logChange(who, `${old?.label} · Dépenses : ${show(old?.spent)} → ${show(value)}`);
  revalidatePath("/budget");
}

export async function updateBudgetForecast(id: number, value: number | null) {
  const who = await requireSession();
  const [old] = await sql`select label, forecast from budget_lines where id = ${id}`;
  await sql`update budget_lines set forecast = ${value} where id = ${id}`;
  await logChange(who, `${old?.label} · Prévisionnel : ${show(old?.forecast)} → ${show(value)}`);
  revalidatePath("/budget");
}

export async function updateIntervenant(id: number, field: "rate" | "hours", value: number | null) {
  const who = await requireSession();
  const [old] = await sql`select name, rate, hours from intervenants where id = ${id}`;
  await logChange(who, `${old?.name} · ${field === "rate" ? "Taux" : "Volumétrie"} : ${show(old?.[field])} → ${show(value)}`);
  if (field === "rate") await sql`update intervenants set rate = ${value}, rate_note = null where id = ${id}`;
  else await sql`update intervenants set hours = ${value} where id = ${id}`;
  revalidatePath("/intervenants");
}

export async function addIntervenant(name: string, rate: number | null, hours: number | null, index?: number, category: Category = "prestataire"): Promise<number> {
  const who = await requireSession();
  await logChange(who, `Intervenant ajouté : ${name.trim()}`);
  const clean = name.trim();
  if (!clean) throw new Error("Nom obligatoire");
  const [row] = await sql`insert into intervenants (category, name, rate, hours, position)
    values (${category}, ${clean}, ${rate}, ${hours}, (select coalesce(max(position), 0) + 1 from intervenants))
    returning id`;
  if (index !== undefined) await moveIntervenant(row.id, index);
  revalidatePath("/intervenants");
  return row.id;
}

// ---------- Budget tree ----------

type LineRow = { id: number; label: string; kind: string; forecast: number | null; spent: number | null; parentId: number | null; position: number };

const refreshBudget = () => {
  revalidatePath("/budget");
  revalidatePath("/scenarios");
};

export async function addBudgetLine(parentId: number | null, label: string, index?: number): Promise<number> {
  const who = await requireSession();
  await logChange(who, `Rubrique ajoutée${parentId === null ? "" : " (sous-rubrique)"}`);
  let forecast: number | null = null;
  let spent: number | null = null;
  if (parentId !== null) {
    const [kids] = await sql`select count(*)::int c from budget_lines where parent_id = ${parentId}`;
    if (kids.c === 0) {
      // The parent becomes a sum of its children: its own amounts move to the new child so the totals stay the same.
      const [p] = await sql`select forecast, spent from budget_lines where id = ${parentId}`;
      forecast = p?.forecast ?? null;
      spent = p?.spent ?? null;
      await sql`update budget_lines set forecast = null, spent = null where id = ${parentId}`;
    }
  }
  const [row] = await sql`insert into budget_lines (label, kind, forecast, spent, parent_id, position)
    values (${label.trim() || "Nouvelle rubrique"}, 'amount', ${forecast}, ${spent}, ${parentId},
      (select coalesce(max(position), -1) + 1 from budget_lines where parent_id is not distinct from ${parentId}))
    returning id`;
  if (index !== undefined) await moveBudgetLine(row.id, parentId, index);
  refreshBudget();
  return row.id;
}

export async function renameBudgetLine(id: number, label: string) {
  const who = await requireSession();
  if (!label.trim()) return;
  const [old] = await sql`select label from budget_lines where id = ${id}`;
  await logChange(who, `Rubrique renommée : ${old?.label} → ${label.trim()}`);
  await sql`update budget_lines set label = ${label.trim()} where id = ${id}`;
  refreshBudget();
}

/** Deletes a row and everything under it. Returns the deleted rows so the caller can offer an undo. */
export async function deleteBudgetLine(id: number): Promise<LineRow[]> {
  const who = await requireSession();
  const rows = await sql`with recursive t as (
      select * from budget_lines where id = ${id}
      union all select b.* from budget_lines b join t on b.parent_id = t.id)
    select id, label, kind, forecast, spent, parent_id, position from t`;
  await sql`delete from budget_lines where id = ${id}`;
  await logChange(who, `Rubrique supprimée : ${rows[0]?.label}${rows.length > 1 ? ` (+ ${rows.length - 1} sous-lignes)` : ""}`);
  refreshBudget();
  return rows.map((r) => ({ id: r.id, label: r.label, kind: r.kind, forecast: r.forecast === null ? null : Number(r.forecast), spent: r.spent === null ? null : Number(r.spent), parentId: r.parent_id, position: r.position }));
}

export async function restoreBudgetLines(rows: LineRow[]) {
  await requireSession();
  const ids = new Map<number, number>();
  for (const r of rows) {
    // Parents come before their children in the list; the root keeps its original parent.
    const parent = r.parentId === null ? null : (ids.get(r.parentId) ?? r.parentId);
    const [exists] = parent === null ? [{}] : await sql`select 1 from budget_lines where id = ${parent}`;
    const [row] = await sql`insert into budget_lines (label, kind, forecast, spent, parent_id, position)
      values (${r.label}, ${r.kind}, ${r.forecast}, ${r.spent}, ${exists ? parent : null}, ${r.position}) returning id`;
    ids.set(r.id, row.id);
  }
  refreshBudget();
}

/** Moves a row under `parentId` (null = top level) at `index` among its new siblings. */
export async function moveBudgetLine(id: number, parentId: number | null, index: number) {
  const who = await requireSession();
  if (parentId === id) return;
  const [moved] = await sql`select label from budget_lines where id = ${id}`;
  await logChange(who, `Rubrique déplacée : ${moved?.label}`);
  if (parentId !== null) {
    const [loop] = await sql`with recursive a as (
        select id, parent_id from budget_lines where id = ${parentId}
        union all select b.id, b.parent_id from budget_lines b join a on b.id = a.parent_id)
      select 1 from a where id = ${id}`;
    if (loop) return; // would put a row inside itself
    const [kids] = await sql`select count(*)::int c from budget_lines where parent_id = ${parentId}`;
    if (kids.c === 0) {
      // The target becomes a sum of its children: keep its own amounts, as a first child, so no total changes.
      const [p] = await sql`select forecast, spent from budget_lines where id = ${parentId}`;
      if (p?.forecast !== null || p?.spent !== null) {
        await sql`insert into budget_lines (label, kind, forecast, spent, parent_id, position) values ('Non détaillé', 'amount', ${p.forecast}, ${p.spent}, ${parentId}, -1)`;
        await sql`update budget_lines set forecast = null, spent = null where id = ${parentId}`;
      }
    }
  }
  const sibs = (await sql`select id from budget_lines where parent_id is not distinct from ${parentId} and kind not in ('info','target') and id <> ${id} order by position, id`).map((r) => r.id as number);
  sibs.splice(Math.max(0, Math.min(index, sibs.length)), 0, id);
  await sql`update budget_lines set parent_id = ${parentId} where id = ${id}`;
  await sql`update budget_lines b set position = v.p from (select * from unnest(${sibs}::int[], ${sibs.map((_, i) => i)}::int[]) as t(id, p)) v where b.id = v.id`;
  refreshBudget();
}

// ---------- Intervenants rows ----------

type Category = "prestataire" | "contractuel";
type IntervenantRow = { category: Category; name: string; rate: number | null; rateNote: string | null; altRate: number | null; hours: number | null; position: number };

export async function renameIntervenant(id: number, name: string) {
  const who = await requireSession();
  if (!name.trim()) return;
  const [old] = await sql`select name from intervenants where id = ${id}`;
  await logChange(who, `Intervenant renommé : ${old?.name} → ${name.trim()}`);
  await sql`update intervenants set name = ${name.trim()} where id = ${id}`;
  revalidatePath("/intervenants");
}

export async function deleteIntervenant(id: number): Promise<IntervenantRow | null> {
  const who = await requireSession();
  const [r] = await sql`delete from intervenants where id = ${id} returning category, name, rate, rate_note, alt_rate, hours, position`;
  revalidatePath("/intervenants");
  if (!r) return null;
  await logChange(who, `Intervenant supprimé : ${r.name}`);
  const n = (v: string | null) => (v === null ? null : Number(v));
  return { category: r.category as Category, name: r.name, rate: n(r.rate), rateNote: r.rate_note, altRate: n(r.alt_rate), hours: n(r.hours), position: r.position };
}

export async function restoreIntervenant(r: IntervenantRow) {
  await requireSession();
  await sql`insert into intervenants (category, name, rate, rate_note, alt_rate, hours, position)
    values (${r.category}, ${r.name}, ${r.rate}, ${r.rateNote}, ${r.altRate}, ${r.hours}, ${r.position})`;
  revalidatePath("/intervenants");
}

/** Moves an intervenant to `index` in its category's list (the position slots already in use are reused). */
export async function moveIntervenant(id: number, index: number) {
  await requireSession();
  const rows = await sql`select id, position from intervenants where category = (select category from intervenants where id = ${id}) order by position, id`;
  const slots = rows.map((r) => r.position as number);
  const ids = rows.map((r) => r.id as number).filter((x) => x !== id);
  ids.splice(Math.max(0, Math.min(index, ids.length)), 0, id);
  await sql`update intervenants i set position = v.p from (select * from unnest(${ids}::int[], ${slots}::int[]) as t(id, p)) v where i.id = v.id`;
  revalidatePath("/intervenants");
}

// ---------- Budget details (breakdown of a rubrique) ----------

type DetailRow = { id: number; lineId: number; label: string; forecast: number | null; spent: number | null; date: string | null; note: string; position: number };

export async function addBudgetDetail(lineId: number, label: string, index?: number): Promise<number> {
  const who = await requireSession();
  const [owner] = await sql`select label from budget_lines where id = ${lineId}`;
  await logChange(who, `${owner?.label} · Ligne de détail ajoutée`);
  let forecast: number | null = null;
  let spent: number | null = null;
  const [existing] = await sql`select count(*)::int c from budget_details where line_id = ${lineId}`;
  if (existing.c === 0) {
    // The rubrique becomes the sum of its details: its own amounts move to the first one so the totals stay the same.
    const [l] = await sql`select forecast, spent from budget_lines where id = ${lineId}`;
    forecast = l?.forecast === null || l?.forecast === undefined ? null : Number(l.forecast);
    spent = l?.spent === null || l?.spent === undefined ? null : Number(l.spent);
    await sql`update budget_lines set forecast = null, spent = null where id = ${lineId}`;
  }
  const ids = (await sql`select id from budget_details where line_id = ${lineId} order by position, id`).map((r) => r.id as number);
  const [row] = await sql`insert into budget_details (line_id, label, forecast, spent, position)
    values (${lineId}, ${label}, ${forecast}, ${spent}, ${ids.length}) returning id`;
  ids.splice(Math.max(0, Math.min(index ?? ids.length, ids.length)), 0, row.id);
  await sql`update budget_details d set position = v.p from (select * from unnest(${ids}::int[], ${ids.map((_, i) => i)}::int[]) as t(id, p)) v where d.id = v.id`;
  refreshBudget();
  return row.id;
}

export async function updateBudgetDetail(id: number, field: "label" | "forecast" | "spent" | "date" | "note", value: string | number | null) {
  const who = await requireSession();
  const [old] = await sql`select d.label, l.label as owner, d.forecast, d.spent, d.note, d.date::text as date from budget_details d join budget_lines l on l.id = d.line_id where d.id = ${id}`;
  const names = { label: "Libellé", forecast: "Prévisionnel", spent: "Dépenses", date: "Date", note: "Note" };
  const before = field === "forecast" || field === "spent" ? show(old?.[field]) : String(old?.[field] ?? "–");
  const after = field === "forecast" || field === "spent" ? show(value as number | null) : String(value || "–");
  await logChange(who, `${old?.owner} · ${old?.label || "Sans titre"} · ${names[field]} : ${before} → ${after}`);
  if (field === "label") await sql`update budget_details set label = ${String(value ?? "")} where id = ${id}`;
  else if (field === "note") await sql`update budget_details set note = ${String(value ?? "")} where id = ${id}`;
  else if (field === "forecast") await sql`update budget_details set forecast = ${value as number | null} where id = ${id}`;
  else if (field === "spent") await sql`update budget_details set spent = ${value as number | null} where id = ${id}`;
  else await sql`update budget_details set date = ${(value as string | null) || null} where id = ${id}`;
  refreshBudget();
}

export async function deleteBudgetDetail(id: number): Promise<DetailRow | null> {
  const who = await requireSession();
  const [r] = await sql`delete from budget_details where id = ${id} returning line_id, label, forecast, spent, to_char(date, 'YYYY-MM-DD') as date, note, position`;
  refreshBudget();
  if (!r) return null;
  await logChange(who, `Ligne de détail supprimée : ${r.label || "Sans titre"}`);
  const n = (v: string | null) => (v === null ? null : Number(v));
  return { id, lineId: r.line_id, label: r.label, forecast: n(r.forecast), spent: n(r.spent), date: r.date, note: r.note, position: r.position };
}

export async function restoreBudgetDetail(r: DetailRow) {
  await requireSession();
  await sql`insert into budget_details (id, line_id, label, forecast, spent, date, note, position)
    values (${r.id}, ${r.lineId}, ${r.label}, ${r.forecast}, ${r.spent}, ${r.date}, ${r.note}, ${r.position})`;
  refreshBudget();
}
