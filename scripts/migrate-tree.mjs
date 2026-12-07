import { neon } from "@neondatabase/serverless";

const mode = process.argv[2];
if (mode !== "mock" && mode !== "real") {
  console.error("Usage: migrate-tree.mjs mock|real");
  process.exit(1);
}
const sql = neon(mode === "mock" ? process.env.MOCK_DATABASE_URL : process.env.DATABASE_URL);

// Additive only: existing rows keep their kind, so the previous version of the app keeps working.
await sql`alter table budget_lines add column if not exists parent_id int references budget_lines(id) on delete cascade`;
// "sub" rows used to attach to the amount row above them: make that explicit.
await sql`update budget_lines b set parent_id = (
  select a.id from budget_lines a where a.kind = 'amount' and a.position < b.position and a.parent_id is null
  order by a.position desc limit 1) where b.kind = 'sub' and b.parent_id is null`;
console.log("migrated", mode, (await sql`select count(*)::int c from budget_lines where parent_id is not null`)[0].c, "children");
