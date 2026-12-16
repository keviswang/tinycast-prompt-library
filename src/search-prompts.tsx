import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Color,
  Form,
  Icon,
  List,
  LocalStorage,
  Toast,
  confirmAlert,
  showToast,
  useNavigation,
} from "@raycast/api";
import { randomUUID } from "node:crypto";
import { closeSync, openSync, readFileSync, statSync, writeSync } from "node:fs";
import { join } from "node:path";
import { useEffect, useRef, useState } from "react";
import { syncGist, type SyncState } from "./gist";
import { decode, encode, merge, parseTags, search, type Prompt } from "./library";

const key = "prompt-library";
const syncKey = "gist-sync";
const maxBytes = 10 * 1024 * 1024;

type Fields = { title: string; body: string; tags: string; favorite: boolean };

function exportLibrary(folder: string, prompts: Prompt[]) {
  const name = `prompt-library-${new Date().toISOString().replace(/:/g, "-")}.json`;
  const bytes = Buffer.from(encode(prompts));
  // Tinycast's writeFileSync ignores file flags and permissions.
  const fd = openSync(join(folder, name), "wx", 0o600);
  try {
    if (writeSync(fd, bytes) !== bytes.length) throw new Error("Incomplete export. Retry in another folder.");
  } finally {
    closeSync(fd);
  }
  return name;
}

function Editor({ prompt, save }: { prompt?: Prompt; save: (values: Fields) => Promise<void> }) {
  return (
    <Form
      navigationTitle={prompt ? "Edit Prompt" : "New Prompt"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Prompt" onSubmit={save} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title="Title"
        defaultValue={prompt?.title}
        placeholder="Explain a pull request"
      />
      <Form.TextArea
        id="body"
        title="Prompt"
        defaultValue={prompt?.body}
        placeholder="Write your prompt here…"
      />
      <Form.TextField
        id="tags"
        title="Tags"
        defaultValue={prompt?.tags.join(", ")}
        placeholder="code, review"
      />
      <Form.Checkbox id="favorite" label="Add to Favorites" defaultValue={prompt?.favorite} />
    </Form>
  );
}

function Transfer({ importing, submit }: { importing: boolean; submit: (path: string) => Promise<void> }) {
  const title = importing ? "Import Prompts" : "Export Library";
  return (
    <Form
      navigationTitle={title}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={title} onSubmit={({ paths }: { paths: string[] }) => submit(paths[0])} />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="paths"
        title={importing ? "JSON File" : "Save in Folder"}
        canChooseFiles={importing}
        canChooseDirectories={!importing}
        allowMultipleSelection={false}
      />
      <Form.Description
        text={
          importing
            ? "Only new IDs will be added. Existing prompts will stay as they are."
            : "The JSON file contains all prompts, tags, favorites and usage history in plain text."
        }
      />
    </Form>
  );
}

export default function SearchPrompts() {
  const [prompts, setPrompts] = useState<Prompt[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState("");
  const busy = useRef(false);
  const { push, pop } = useNavigation();

  async function load() {
    setLoading(true);
    try {
      const stored = await LocalStorage.getItem<string>(key);
      setPrompts(stored === undefined ? [] : decode(stored));
      setLoadError(false);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function run(task: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    try {
      await task();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Action failed",
        message: error instanceof Error ? error.message : "Please try again.",
      });
    } finally {
      busy.current = false;
    }
  }

  async function persist(next: Prompt[]) {
    const json = encode(next);
    if (Buffer.byteLength(json) > maxBytes) throw new Error("Library exceeds 10 MiB. No changes saved.");
    await LocalStorage.setItem(key, json);
    setPrompts(next);
    if (tag && !next.some((p) => p.tags.includes(tag))) setTag("");
  }

  function replace(prompt: Prompt) {
    return persist(prompts.map((p) => (p.id === prompt.id ? prompt : p)));
  }

  function edit(prompt?: Prompt) {
    if (busy.current) return;
    push(
      <Editor
        prompt={prompt}
        save={(values) =>
          run(async () => {
            const { title, body, tags, favorite } = values;
            if (!title.trim() || !body.trim()) throw new Error("Enter both a title and a prompt.");
            const fields = { title: title.trim(), body, tags: parseTags(tags), favorite };
            if (prompt) {
              await replace({ ...prompt, ...fields });
            } else {
              await persist([...prompts, { ...fields, id: randomUUID(), lastUsed: 0, uses: 0 }]);
            }
            setQuery("");
            setTag("");
            pop();
          })
        }
      />
    );
  }

  function transfer(importing: boolean) {
    if (busy.current) return;
    push(
      <Transfer
        importing={importing}
        submit={(path) =>
          run(async () => {
            if (!path) throw new Error(importing ? "Choose a JSON file." : "Choose a folder.");
            let message;
            if (importing) {
              const file = statSync(path);
              if (!file.isFile() || file.size > maxBytes) throw new Error("Choose a JSON file up to 10 MiB.");
              const incoming = decode(readFileSync(path, "utf8"));
              const next = merge(prompts, incoming);
              const added = next.length - prompts.length;
              if (added) await persist(next);
              message = `${added} added, ${incoming.length - added} skipped`;
              setQuery("");
              setTag("");
            } else {
              message = exportLibrary(path, prompts);
            }
            pop();
            await showToast({
              style: Toast.Style.Success,
              title: importing ? "Import Complete" : "Library Exported",
              message,
            });
          })
        }
      />
    );
  }

  function openSyncForm() {
    return run(async () => {
      const raw = await LocalStorage.getItem<string>(syncKey);
      const saved: SyncState | undefined = raw === undefined ? undefined : JSON.parse(raw);
      function submit({ gistId }: { gistId: string }) {
        return run(async () => {
          const progress = await showToast({ style: Toast.Style.Animated, title: "Checking GitHub Gist…" });
          const result = await syncGist(prompts, gistId, saved, async (message) => {
            const approved = await confirmAlert({
              title: "Review Gist Sync",
              message,
              primaryAction: { title: "Sync" },
            });
            if (approved) progress.title = "Syncing GitHub Gist…";
            return approved;
          }).finally(() => progress.hide());
          if (!result) return;
          try {
            await persist(result.prompts);
            await LocalStorage.setItem(syncKey, JSON.stringify(result.state));
          } catch {
            throw new Error(
              "GitHub sync finished, but local saving failed. Check your Gists before retrying."
            );
          }
          setQuery("");
          setTag("");
          pop();
          await showToast({
            style: Toast.Style.Success,
            title: "Gist Synced",
            message: `${result.prompts.length} prompts · ${result.conflicts} conflicts. Reopen Sync to see the Gist ID.`,
          });
        });
      }
      push(
        <Form
          navigationTitle="Sync with GitHub Gist"
          actions={
            <ActionPanel>
              <Action.SubmitForm title="Review Sync" onSubmit={submit} />
            </ActionPanel>
          }
        >
          <Form.TextField
            id="gistId"
            title="Gist ID"
            defaultValue={saved?.id}
            placeholder="Leave blank to create a secret Gist"
          />
          <Form.Description text="Uses GitHub CLI (gh auth login). On another Mac, enter the same Gist ID. Clear the ID to create a new Gist." />
          <Form.Description text="Sync includes prompt text, titles, tags and favorites. Usage stays on this Mac. Anyone with the secret URL can read the Gist." />
        </Form>
      );
    });
  }

  function send(prompt: Prompt, paste: boolean) {
    return run(async () => {
      // Pasting can close Tinycast and stop the extension immediately.
      const uses = Math.min(prompt.uses + 1, Number.MAX_SAFE_INTEGER);
      await replace({ ...prompt, lastUsed: Date.now(), uses });
      if (paste) {
        await Clipboard.paste(prompt.body);
      } else {
        await Clipboard.copy(prompt.body);
        await showToast({ style: Toast.Style.Success, title: "Prompt Copied" });
      }
    });
  }

  function remove(prompt: Prompt) {
    return run(async () => {
      if (
        await confirmAlert({
          title: `Delete “${prompt.title}”?`,
          message: "This cannot be undone.",
          primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
        })
      ) {
        await persist(prompts.filter((p) => p.id !== prompt.id));
      }
    });
  }

  function actions(prompt?: Prompt) {
    return (
      <ActionPanel>
        {prompt && (
          <ActionPanel.Section>
            <Action title="Paste Prompt" icon={Icon.Clipboard} onAction={() => send(prompt, true)} />
            <Action
              title="Copy Prompt"
              icon={Icon.CopyClipboard}
              shortcut={{ modifiers: ["cmd"], key: "return" }}
              onAction={() => send(prompt, false)}
            />
            <Action
              title={prompt.favorite ? "Remove from Favorites" : "Add to Favorites"}
              icon={Icon.Star}
              shortcut={{ modifiers: ["cmd"], key: "d" }}
              onAction={() => run(() => replace({ ...prompt, favorite: !prompt.favorite }))}
            />
            <Action
              title="Edit Prompt"
              icon={Icon.Pencil}
              shortcut={{ modifiers: ["cmd"], key: "e" }}
              onAction={() => edit(prompt)}
            />
          </ActionPanel.Section>
        )}
        <ActionPanel.Section>
          <Action
            title="New Prompt"
            icon={Icon.Plus}
            shortcut={{ modifiers: ["cmd"], key: "n" }}
            onAction={() => edit()}
          />
          <Action title="Import Prompts" icon={Icon.ArrowDownCircle} onAction={() => transfer(true)} />
          <Action title="Sync with GitHub Gist" icon={Icon.Cloud} onAction={openSyncForm} />
          {prompts.length > 0 && (
            <Action title="Export Library" icon={Icon.ArrowUpCircle} onAction={() => transfer(false)} />
          )}
        </ActionPanel.Section>
        {prompt && (
          <Action
            title="Delete Prompt"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={{ modifiers: ["ctrl"], key: "x" }}
            onAction={() => remove(prompt)}
          />
        )}
      </ActionPanel>
    );
  }

  if (loading) return <List isLoading />;
  if (loadError)
    return (
      <List
        actions={
          <ActionPanel>
            <Action title="Retry" icon={Icon.TwoArrowsClockwise} onAction={load} />
          </ActionPanel>
        }
      >
        <List.EmptyView
          title="Cannot Read Library"
          description="Your data was left untouched. Retry before making changes."
        />
      </List>
    );

  const tags = [...new Set(prompts.flatMap((p) => p.tags))].sort();
  const results = search(prompts, query, tag);
  const groups = [
    { title: "Favorites", items: results.filter((p) => p.favorite) },
    { title: "Recently Used", items: results.filter((p) => !p.favorite && p.lastUsed) },
    { title: "Prompts", items: results.filter((p) => !p.favorite && !p.lastUsed) },
  ];

  return (
    <List
      isShowingDetail={results.length > 0}
      filtering={false}
      searchText={query}
      onSearchTextChange={setQuery}
      actions={results.length ? undefined : actions()}
      searchBarPlaceholder="Search titles, prompts and tags…"
      searchBarAccessory={
        tags.length ? (
          <List.Dropdown tooltip="Filter by Tag" value={tag} onChange={setTag}>
            <List.Dropdown.Item title="All Tags" value="" />
            {tags.map((t) => (
              <List.Dropdown.Item key={t} title={t} value={t} />
            ))}
          </List.Dropdown>
        ) : undefined
      }
    >
      {!results.length && (
        <List.EmptyView
          title={prompts.length ? "No Matching Prompts" : "Your Prompt Library"}
          icon={prompts.length ? Icon.MagnifyingGlass : Icon.TextDocument}
          description={
            prompts.length
              ? "Try another search or tag."
              : "Press Return to create a prompt or ⌘ K to import a library."
          }
        />
      )}
      {groups.map(
        ({ title, items }) =>
          items.length > 0 && (
            <List.Section key={title} title={title} subtitle={String(items.length)}>
              {items.map((p) => (
                <List.Item
                  key={p.id}
                  id={p.id}
                  title={p.title}
                  icon={p.favorite ? { source: Icon.Star, tintColor: Color.Yellow } : Icon.TextDocument}
                  detail={
                    <List.Item.Detail
                      markdown={preview(p.body)}
                      metadata={
                        <List.Item.Detail.Metadata>
                          {p.tags.length > 0 && (
                            <List.Item.Detail.Metadata.Label title="Tags" text={p.tags.join(" · ")} />
                          )}
                          <List.Item.Detail.Metadata.Label title="Uses" text={String(p.uses)} />
                        </List.Item.Detail.Metadata>
                      }
                    />
                  }
                  actions={actions(p)}
                />
              ))}
            </List.Section>
          )
      )}
    </List>
  );
}

// Tinycast loads standalone Markdown and HTML images as soon as the row is highlighted.
function preview(body: string) {
  return body.replace(/^([^\S\r\n]*)(?=!\[|<img)/gim, "$1\\");
}
