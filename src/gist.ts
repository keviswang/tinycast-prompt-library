import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { decode, type Prompt } from "./library.ts";

const filename = "tinycast-prompt-library.json";
const maxBytes = 1_000_000;
const gistId = /^[a-f0-9]{20,64}$/i;
export type SyncState = { id: string; hashes: [string, string][] };

function shared({ id, title, body, tags, favorite }: Prompt) {
  return { id, title, body, tags, favorite };
}

function hash(prompt: Prompt) {
  return createHash("sha256")
    .update(JSON.stringify(shared(prompt)))
    .digest("hex");
}

export function reconcile(local: Prompt[], remote: Prompt[], base: Map<string, string>) {
  const here = new Map(local.map((p) => [p.id, p]));
  const there = new Map(remote.map((p) => [p.id, p]));
  const result = new Map<string, Prompt>();
  let conflicts = 0;
  for (const id of new Set([...here.keys(), ...there.keys()])) {
    const a = here.get(id);
    const b = there.get(id);
    const previous = base.get(id);
    if (!a || !b) {
      const only = (a ?? b)!;
      // A deletion wins only when the remaining copy has not been edited.
      if (hash(only) !== previous) result.set(id, only);
      continue;
    }
    const left = hash(a);
    const right = hash(b);
    if (left === right || right === previous) {
      result.set(id, a);
    } else {
      result.set(id, { ...b, uses: a.uses, lastUsed: a.lastUsed });
      if (left !== previous) {
        // The same retry after a successful upload must not create a third copy.
        const copyId = "conflict-" + left;
        const copy = { ...a, id: copyId, title: a.title + " (local copy)" };
        const existing = here.get(copyId) ?? there.get(copyId);
        if (existing && hash(existing) !== hash(copy)) throw new Error("Conflict copy ID already in use.");
        result.set(copyId, copy);
        conflicts++;
      }
    }
  }
  const prompts = [...result.values()];
  const summary = (side: Map<string, Prompt>) => {
    const deleted = [...side.keys()].filter((id) => !result.has(id)).length;
    const changed = prompts.filter((p) => {
      const old = side.get(p.id);
      return old && old !== p && JSON.stringify(shared(old)) !== JSON.stringify(shared(p));
    }).length;
    return `${result.size - side.size + deleted} added, ${changed} edited, ${deleted} deleted`;
  };
  return { prompts, conflicts, summary: `Mac: ${summary(here)}\nGist: ${summary(there)}` };
}

type Gist = {
  id: string;
  public: boolean;
  owner?: { id: number };
  truncated?: boolean;
  files?: Record<string, { content?: string; truncated?: boolean }>;
};

function readGist(gist: Gist, owner: number, id: string) {
  if (gist?.id !== id || gist.public !== false || gist.owner?.id !== owner) {
    throw new Error("Choose a secret Gist owned by the signed-in GitHub account.");
  }
  const file = gist.files?.[filename];
  if (
    gist.truncated ||
    file?.truncated ||
    typeof file?.content !== "string" ||
    Buffer.byteLength(file.content) > maxBytes
  ) {
    throw new Error(`Expected a complete ${filename} of at most 1 MB.`);
  }
  return file.content;
}

function github<T>(endpoint: string, method = "GET", payload?: object): Promise<T> {
  const command = ["/opt/homebrew/bin/gh", "/usr/local/bin/gh"].find((path) => existsSync(path)) ?? "gh";
  const args = ["api", "--hostname", "github.com", "--method", method, endpoint];
  if (payload) args.push("--input", "-");
  // Tinycast's execFile shim forwards input to stdin. Keep prompts out of process arguments.
  const options = { timeout: 30000, input: JSON.stringify(payload) };
  return new Promise((resolve, reject) => {
    execFile(command, args, options, (error, stdout) => {
      if (error) {
        reject(
          new Error("GitHub request failed. Check gh auth status, Gist permissions, ID and connection.")
        );
        return;
      }
      try {
        resolve(JSON.parse(stdout));
      } catch {
        reject(new Error("Invalid response from GitHub CLI."));
      }
    });
  });
}

export async function syncGist(
  local: Prompt[],
  input: string,
  saved: SyncState | undefined,
  approve: (message: string) => Promise<boolean>
) {
  let id = input.trim().toLowerCase();
  if (id && !gistId.test(id)) throw new Error("Enter the Gist ID only, without the URL.");
  if (!id && !local.length) throw new Error("Enter a Gist ID or add a prompt before creating a Gist.");
  const user = await github<{ id: number; login: string }>("user");
  if (!Number.isSafeInteger(user?.id) || !user.login) throw new Error("Check your GitHub CLI login.");
  const path = id ? "gists/" + id : "gists";
  const read = async () => readGist(await github<Gist>(path), user.id, id);
  const original = id ? await read() : undefined;
  const remote = original === undefined ? [] : decode(original).map((p) => ({ ...p, lastUsed: 0, uses: 0 }));
  const base = new Map(saved?.id === id ? saved.hashes : []);
  const { prompts, conflicts, summary } = reconcile(local, remote, base);
  const records = prompts.map(shared).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const content = JSON.stringify({ version: 1, prompts: records });
  if (Buffer.byteLength(content) > maxBytes)
    throw new Error("Gist sync supports up to 1 MB. Use JSON export.");
  const target = id ? "Sync secret Gist" : "Create a secret Gist";
  if (
    !(await approve(
      `${target} as @${user.login}?\n${summary}\n${conflicts} conflicts (both copies kept).\nAnyone with the URL can read the prompts and revision history.`
    ))
  )
    return;

  if (id && (await read()) !== original) throw new Error("Gist changed while reviewing. Sync again.");
  if (content !== original) {
    const files = { [filename]: { content } };
    const result = id
      ? await github<Gist>(path, "PATCH", { files })
      : await github<Gist>(path, "POST", { public: false, description: "Tinycast Prompt Library", files });
    if (!id) id = result?.id;
    if (!id || !gistId.test(id) || readGist(result, user.id, id) !== content) {
      throw new Error("Could not verify the upload. Check your Gists before retrying.");
    }
  }
  const state: SyncState = { id, hashes: prompts.map((p) => [p.id, hash(p)]) };
  return { prompts, state, conflicts };
}
