// A private in-memory Postgres built from the project's own migration files, so the database's rules are tested
// without touching the shop's data. Only the parts Lovable Cloud provides itself are stood in for.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const CLOUD_STAND_INS = `
  create role anon; create role authenticated; create role service_role;
  create schema extensions; create extension pgcrypto with schema extensions;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create function auth.role() returns text language sql as $$ select nullif(current_setting('test.role', true), '') $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean);
  create table storage.objects (id serial, bucket_id text, name text);
  alter table storage.objects enable row level security;
  create function storage.operation() returns text language sql as $$ select current_setting('storage.operation', true) $$;
  create function storage.allow_only_operation(text) returns boolean language sql as $$ select storage.operation() = 'storage.' || $1 $$;
  create schema net;
  create table net.sent (url text, headers jsonb);
  create function net.http_post(url text, body jsonb, headers jsonb) returns bigint language sql as $$ insert into net.sent values (url, headers); select 1::bigint $$;
  create publication supabase_realtime;
  grant usage on schema public, auth, extensions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

export async function testDatabase(): Promise<PGlite> {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(CLOUD_STAND_INS);
  const folder = join(process.cwd(), "drizzle/migrations");
  for (const file of readdirSync(folder).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(folder, file), "utf8"));
  }
  return db;
}
