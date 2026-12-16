import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { createContext, runInContext } from "node:vm";

// Run the release bundle in Tinycast's own JS runtime, without touching user data.
const runtime = readFileSync(
  "/Applications/Tinycast.app/Contents/Resources/RaycastRuntime.generated.js",
  "utf8"
);
const bundle = readFileSync("dist/tinycast-prompt-library/search-prompts.js", "utf8");
const context = createContext({});
let tree,
  stored = "invalid",
  clipboard,
  backup,
  toast,
  confirm = false,
  rejectWrite = false;
const errors = [];
let gistState = null,
  request,
  remote,
  failGithub = false,
  race = false,
  failUpload = false;
const writes = [];
const filename = "tinycast-prompt-library.json";
const gistId = "ab".repeat(16);
const user = { id: 123, login: "test-user" };

function githubResponse() {
  const { args, input, shell, command } = request;
  assert.match(command, /(^|\/)gh$/);
  assert.equal(shell, false);
  assert.deepEqual(args.slice(0, 4), ["api", "--hostname", "github.com", "--method"]);
  const [, , , , method, path] = args;
  if (failGithub || (failUpload && method === "PATCH"))
    return { status: 1, stdout: "", stderr: Buffer.from("sensitive stderr").toString("base64") };
  if (method !== "GET") {
    assert.deepEqual(args.slice(6), ["--input", "-"]);
    assert.equal(path, method === "POST" ? "gists" : "gists/" + gistId);
    const payload = JSON.parse(Buffer.from(input, "base64").toString());
    if (method === "POST") assert.equal(payload.public, false);
    remote = { id: gistId, owner: user, public: false, ...payload };
    writes.push(method);
  } else {
    assert.ok(path === "user" || path === "gists/" + gistId);
  }
  const result = path === "user" ? user : remote;
  return { status: 0, stdout: Buffer.from(JSON.stringify(result)).toString("base64"), stderr: "" };
}
const host = {
  render: (_, json) => {
    tree = JSON.parse(json);
  },
  failed: (_, message) => errors.push(message),
  log: console.log,
  navigationDepthChanged() {},
  finished() {},
  fieldCommand() {},
  startTimer: (id, ms) => setTimeout(() => context.__tinycast.fireTimer(id), ms),
  clearTimer() {},
  invoke(id, api, method, json) {
    const args = JSON.parse(json);
    let value = null;
    switch (api + "." + method) {
      case "storage.get":
        value = args[0] === "gist-sync" ? gistState : stored;
        break;
      case "storage.set":
        if (rejectWrite) {
          queueMicrotask(() => context.__tinycast.settle(String(id), false, "Storage full"));
          return;
        }
        if (args[0] === "gist-sync") gistState = args[1];
        else stored = args[1];
        break;
      case "proc.wait":
        value = githubResponse();
        break;
      case "clipboard.copy":
      case "clipboard.paste":
        clipboard = { method, ...args[0] };
        break;
      case "feedback.confirmAlert":
        if (race) remote.files[filename].content += " ";
        value = confirm;
        break;
      case "feedback.updateToast":
      case "feedback.hideToast":
        break;
      case "feedback.showToast":
        toast = args[0];
        value = 1;
        break;
      default:
        errors.push(api + "." + method);
    }
    queueMicrotask(() => context.__tinycast.settle(String(id), true, JSON.stringify(value)));
  },
  invokeSync(api, method, json) {
    const args = JSON.parse(json);
    let value = null;
    switch (api + "." + method) {
      case "proc.start":
        request = args[0];
        value = 99;
        break;
      case "fs.exists":
        value = args[0] === "/opt/homebrew/bin/gh";
        break;
      case "crypto.hash":
        value = createHash(args[0]).update(Buffer.from(args[1], "base64")).digest("base64");
        break;
      case "crypto.uuid":
        value = "test-id";
        break;
      case "fs.open":
        assert.ok(args[1] & 2048); // Darwin O_EXCL
        assert.equal(args[2], 0o600);
        value = 3;
        break;
      case "fs.write":
        backup = args[1];
        value = Buffer.from(backup, "base64").length;
        break;
      case "fs.close":
        break;
      case "fs.readFile":
        value = backup;
        break;
      case "fs.stat":
        value = { size: 200, mode: 0o100600, _isFile: true };
        break;
      default:
        errors.push(api + "." + method);
    }
    return JSON.stringify({ ok: true, value });
  },
};
context.__tinycastHost = host;
context.__tinycastCompile = (code) =>
  runInContext(`(function(exports,require,module,__filename,__dirname){\n${code}\n})`, context);
runInContext(runtime, context, { filename: "RaycastRuntime.generated.js" });
const app = context.__tinycast;
const environment = {
  extensionName: "tinycast-prompt-library",
  commandName: "search-prompts",
  commandMode: "view",
  assetsPath: "/tmp",
  supportPath: "/tmp",
  appearance: "dark",
  launchType: "userInitiated",
};
app.boot(
  JSON.stringify({
    environment,
    node: { arch: "arm64", env: {}, cwd: "/tmp", homedir: "/tmp", tmpdir: "/tmp" },
  })
);
app.start("s", bundle, "search-prompts.js", "/tmp", "view", "{}");

function screen() {
  return tree.children.find((n) => n.props.active).children[0];
}

async function dispatch(handler, ...args) {
  assert.equal(app.dispatch("s", handler.$fn, JSON.stringify(args)), "1");
  await wait(25);
  assert.deepEqual(errors, []);
}

async function action(title) {
  const root = screen();
  const item = root.children[0]?.type === "List.Section" ? root.children[0].children[0] : undefined;
  const panel = item?.props.actions ?? root.props.actions;
  const actions = panel.children.flatMap((a) => (a.type === "Action" ? [a] : a.children));
  const found = actions.find((a) => a.props.title === title);
  assert.ok(found, `Missing ${title} on ${root.type}. Last toast: ${JSON.stringify(toast)}`);
  await dispatch(found.props.onAction);
}

function change(id, value) {
  return dispatch(screen().children.find((field) => field.props.id === id).props.onTinycastChange, value);
}

await wait(50);
assert.deepEqual(errors, []);
assert.equal(screen().children[0].props.title, "Cannot Read Library");
assert.equal(stored, "invalid");
stored = null;
await action("Retry");
assert.equal(screen().children[0].type, "List.EmptyView");
await action("New Prompt");
await action("Save Prompt");
assert.equal(stored, null);
assert.equal(screen().type, "Form");
const body =
  '  中文 **review**\n{clipboard}\n![pixel](https://example.com)\n  <img src="https://example.com">';
await change("title", "Demo");
await change("body", body);
await change("tags", "dev,writing");
rejectWrite = true;
await action("Save Prompt");
assert.equal(stored, null);
assert.equal(screen().type, "Form");
rejectWrite = false;
await action("Save Prompt");
assert.ok(stored, JSON.stringify(toast));
const first = () => JSON.parse(stored).prompts[0];
assert.equal(first().body, body);
const preview = screen().children[0].children[0].props.detail.props.markdown;
assert.equal(preview, body.replace("![", "\\![").replace("<img", "\\<img"));
await dispatch(screen().props.searchBarAccessory.props.onChange, "writing");
assert.equal(screen().props.searchBarAccessory.props.value, "writing");
await dispatch(screen().props.onSearchTextChange, "missing");
assert.equal(screen().children[0].type, "List.EmptyView");
await dispatch(screen().props.onSearchTextChange, "中文 dev");
await action("Add to Favorites");
assert.equal(first().favorite, true);
await action("Edit Prompt");
await change("title", "Edited");
await action("Save Prompt");
assert.equal(first().title, "Edited");
assert.equal(first().favorite, true);
await action("Copy Prompt");
assert.deepEqual(clipboard, { method: "copy", text: body });
await action("Paste Prompt");
assert.deepEqual(clipboard, { method: "paste", text: body });
assert.equal(first().uses, 2);
await action("Export Library");
await change("paths", ["/tmp"]);
await action("Export Library");
assert.equal(Buffer.from(backup, "base64").toString(), stored);
await action("Delete Prompt");
assert.ok(first());
confirm = true;
await action("Delete Prompt");
assert.equal(first(), undefined);
await action("Import Prompts");
await change("paths", ["/tmp/backup.json"]);
const original = backup;
backup = Buffer.from("bad json").toString("base64");
await action("Import Prompts");
assert.equal(first(), undefined);
assert.equal(screen().type, "Form");
backup = original;
await action("Import Prompts");
assert.equal(first()?.body, body, JSON.stringify(toast));
const beforeSync = stored;
await action("Sync with GitHub Gist");
confirm = false;
await action("Review Sync");
assert.deepEqual(writes, []);
assert.equal(stored, beforeSync);
assert.equal(gistState, null);
confirm = true;
await action("Review Sync");
assert.deepEqual(writes, ["POST"], JSON.stringify(toast));
assert.equal(JSON.parse(gistState).id, gistId);
const file = remote.files[filename];
const cloud = JSON.parse(file.content);
assert.deepEqual(cloud.prompts[0], {
  id: "test-id",
  title: "Edited",
  body,
  tags: ["dev", "writing"],
  favorite: true,
});
await action("Sync with GitHub Gist");
assert.equal(screen().children[0].props.value, gistId);
failGithub = true;
await action("Review Sync");
assert.match(toast.message, /gh auth status/);
assert.doesNotMatch(toast.message, /sensitive stderr/);
failGithub = false;
remote.public = true;
await action("Review Sync");
assert.match(toast.message, /secret Gist/);
remote.public = false;
remote.owner = { id: 999 };
await action("Review Sync");
assert.match(toast.message, /owned/);
remote.owner = user;
file.truncated = true;
await action("Review Sync");
assert.match(toast.message, /complete/);
file.truncated = false;
assert.equal(stored, beforeSync);
cloud.prompts[0].title = "From another Mac";
file.content = JSON.stringify(cloud);
await action("Review Sync");
assert.equal(first().title, "From another Mac", JSON.stringify(toast));
assert.equal(first().uses, 2);
assert.deepEqual(writes, ["POST"]);
await action("Remove from Favorites");
await action("Sync with GitHub Gist");
race = true;
await action("Review Sync");
assert.match(toast.message, /changed/);
assert.deepEqual(writes, ["POST"]);
race = false;
const beforeFailedPatch = [stored, gistState];
failUpload = true;
await action("Review Sync");
assert.match(toast.message, /gh auth status/);
assert.deepEqual([stored, gistState], beforeFailedPatch);
failUpload = false;
await action("Review Sync");
assert.deepEqual(writes, ["POST", "PATCH"]);
assert.equal(JSON.parse(remote.files[filename].content).prompts[0].favorite, false);
await action("Delete Prompt");
await action("Sync with GitHub Gist");
await action("Review Sync");
assert.deepEqual(JSON.parse(remote.files[filename].content).prompts, []);
app.stop("s");
console.log("Tinycast runtime smoke test passed");
