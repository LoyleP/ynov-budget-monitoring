import { neon } from "@neondatabase/serverless";

const mode = process.argv[2];
if (mode !== "mock" && mode !== "real") {
  console.error("Usage: migrate-details.mjs mock|real");
  process.exit(1);
}
const sql = neon(mode === "mock" ? process.env.MOCK_DATABASE_URL : process.env.DATABASE_URL);

// Additive only: a new table, existing tables are untouched.
await sql`create table if not exists budget_details (
  id serial primary key,
  line_id int not null references budget_lines(id) on delete cascade,
  label text not null default '',
  forecast numeric,
  spent numeric,
  date date,
  note text not null default '',
  position int not null default 0
)`;
await sql`create table if not exists change_log (
  id serial primary key,
  at timestamptz not null default now(),
  actor text not null,
  text text not null
)`;
console.log("migrated", mode);
