import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { reconcile, syncGist } from "../src/gist.ts";

const fields = { id: "one", title: "Draft", body: "中文", tags: ["dev"], favorite: false };
const original = { ...fields, uses: 5, lastUsed: 123 };
const remote = { ...fields, uses: 0, lastUsed: 0 };
const base = new Map([[fields.id, createHash("sha256").update(JSON.stringify(fields)).digest("hex")]]);

test("first sync merges independent libraries, including an empty Mac", () => {
  const second = { ...remote, id: "two" };
  assert.deepEqual(reconcile([original], [second], new Map()).prompts, [original, second]);
  assert.deepEqual(reconcile([], [remote], new Map()).prompts, [remote]);
});

test("one-sided edits propagate and usage remains local", () => {
  const local = { ...original, body: "local" };
  assert.deepEqual(reconcile([local], [remote], base).prompts, [local]);
  const cloud = { ...remote, title: "renamed", favorite: true };
  assert.deepEqual(reconcile([original], [cloud], base).prompts, [{ ...cloud, uses: 5, lastUsed: 123 }]);
});

test("a deletion propagates unless the surviving copy changed", () => {
  assert.deepEqual(reconcile([original], [], base).prompts, []);
  assert.deepEqual(reconcile([], [remote], base).prompts, []);
  const local = { ...original, tags: ["changed"] };
  assert.deepEqual(reconcile([local], [], base).prompts, [local]);
  const cloud = { ...remote, body: "new" };
  assert.deepEqual(reconcile([], [cloud], base).prompts, [cloud]);
});

test("concurrent changes keep both versions and a retry does not duplicate them", () => {
  const local = { ...original, body: "local" };
  const cloud = { ...remote, body: "cloud" };
  const result = reconcile([local], [cloud], base);
  assert.equal(result.conflicts, 1);
  assert.deepEqual(
    result.prompts.map((p) => p.body),
    ["cloud", "local"]
  );
  assert.notEqual(result.prompts[0].id, result.prompts[1].id);
  assert.deepEqual(reconcile([local], result.prompts, base).prompts, result.prompts);
  assert.equal(reconcile([local], [local], base).conflicts, 0);
});

test("invalid Gist targets and an empty create stop before talking to GitHub", async () => {
  await assert.rejects(syncGist([original], "../user", undefined, assert.fail), /ID only/);
  await assert.rejects(syncGist([], "", undefined, assert.fail), /add a prompt/);
});
