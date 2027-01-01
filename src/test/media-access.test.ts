// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { testDatabase } from "./test-database";

let db: PGlite;

beforeAll(async () => {
  db = await testDatabase();
  await db.exec("grant usage on schema storage to anon; grant select on storage.objects to anon");
  await db.exec(`insert into storage.objects (bucket_id, name) values
    ('media', 'products/a.jpg'), ('media', 'categories/b.jpg'), ('media', 'home/c.jpg'), ('media', 'brand/d.png'),
    ('media', 'customer-logos/e.png'), ('media', 'f.png')`);
}, 60_000);

afterAll(async () => {
  await db.close();
});

describe("pictures and the public key", () => {
  it("lets visitors read shop pictures, and never a customer's logo", async () => {
    await db.exec("set role anon");
    const { rows } = await db.query<{ name: string }>("select name from storage.objects order by name");
    await db.exec("reset role");
    expect(rows.map((r) => r.name)).toEqual(["brand/d.png", "categories/b.jpg", "home/c.jpg", "products/a.jpg"]);
  });
});
