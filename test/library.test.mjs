import test from "node:test";
import assert from "node:assert/strict";
import { decode, encode, merge, parseTags, search } from "../src/library.ts";

const sample = { id: "1", title: "Review Code", body: "  請檢查\n**TypeScript**\n", tags: ["開發", "PR"] };
const pack = (...prompts) => JSON.stringify({ version: 1, prompts });

test("matches terms across title, prompt and tags, ignoring case and width", () => {
  const prompts = decode(pack(sample));
  assert.deepEqual(search(prompts, "ＲＥＶＩＥＷ 檢查 pr  ", "開發"), prompts);
  assert.deepEqual(search(prompts, "typescript missing", ""), []);
  assert.deepEqual(search(prompts, "檢查", "開"), []);
});

test("keeps favorites first, then most recent, then alphabetical without mutating storage", () => {
  const prompts = decode(
    pack(
      { ...sample, id: "a", title: "Z" },
      { ...sample, id: "b", title: "A" },
      { ...sample, id: "c", lastUsed: 500 },
      { ...sample, id: "d", lastUsed: 700 },
      { ...sample, id: "e", favorite: true }
    )
  );
  assert.deepEqual(
    search(prompts, "", "").map((p) => p.id),
    ["e", "d", "c", "b", "a"]
  );
  assert.equal(prompts[0].id, "a");
});

test("trims tags and accepts both Chinese and English separators", () => {
  assert.deepEqual(parseTags(" dev，開發 ,  ,dev "), ["dev", "開發"]);
});

test("round trip preserves text, favorites and usage", () => {
  const original = [{ ...sample, uses: 42, favorite: true, lastUsed: 1234567 }];
  assert.deepEqual(decode(encode(original)), original);
  assert.deepEqual(decode(encode([])), []);
});

test("merging keeps local edits and repeating an import adds nothing", () => {
  const local = decode(pack(sample));
  const incoming = decode(pack({ ...sample, body: "remote" }, { ...sample, id: "2" }));
  const merged = merge(local, incoming);
  assert.equal(merged[0].body, sample.body);
  assert.equal(merged.length, 2);
  assert.deepEqual(merge(merged, incoming), merged);
  assert.equal(local.length, 1);
});

test("rejects the entire backup if its schema or any record is invalid", () => {
  for (const invalid of ["{", "null", "[]", '{"version":2,"prompts":[]}', pack(sample, sample), pack(null)]) {
    assert.throws(() => decode(invalid));
  }
  for (const change of [
    { title: " " },
    { body: 123 },
    { tags: [null] },
    { tags: "tag" },
    { favorite: "false" },
    { uses: -1 },
    { lastUsed: 1.2 },
    { id: "" },
  ]) {
    assert.throws(() => decode(pack(sample, { ...sample, id: "2", ...change })), /entry 2/);
  }
});
