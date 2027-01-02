import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { initializeMockDatabase, mockEvents } from "../scripts/mock-fixtures.mjs";
import { valid } from "../dist/learning/model.js";

test("mock fixtures are valid generic learning and money records", () => {
  const now = Date.now();
  const rows = mockEvents(now);
  assert.ok(rows.length >= 15);
  assert.ok(rows.every(valid));
  assert.ok(rows.some((row) => row.kind === "book"));
  assert.ok(rows.some((row) => row.kind === "session"));
  assert.ok(rows.some((row) => row.kind === "money-plan"));
  assert.ok(rows.some((row) => row.kind === "money-month"));
  assert.equal(rows.filter((row) => row.kind === "money-month").length, 3);
});

test("mock seeding creates an isolated database and refuses duplicate seeding", async () => {
  const directory = await mkdtemp(join(tmpdir(), "lifeolio-mock-test-"));
  const file = join(directory, "mock.sqlite");
  try {
    const count = initializeMockDatabase(file, Date.now());
    const db = new DatabaseSync(file);
    try {
      assert.equal(Number(db.prepare("SELECT COUNT(*) AS count FROM events").get().count), count);
      assert.deepEqual(db.prepare("SELECT DISTINCT owner FROM events").all().map((row) => row.owner), ["local"]);
      assert.throws(() => initializeMockDatabase(file), /non-empty mock database/);
    } finally {
      db.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
