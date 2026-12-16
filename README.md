# Prompt Library for Tinycast

[繁體中文](README.zh-TW.md)

Keep a collection of reusable prompts on your Mac. Open **Search Prompts**, type a few words, preview the Markdown, then press Return to paste into the app you were using.

Search matches the title, body and tags together. For example, `review 中文` finds a prompt tagged `review` whose body includes `中文`. The tag dropdown narrows the list. Favorites come first, followed by recently used prompts and then unused ones in alphabetical order.

## Install

1. Download [tinycast-prompt-library.zip](https://github.com/keviswang/tinycast-prompt-library/releases/latest/download/tinycast-prompt-library.zip) and unzip it. The install folder contains `package.json`, `search-prompts.js` and `assets/`.
2. In [Tinycast](https://tinycast.dev/docs/extensions/installing/), enable **Settings → Extensions**. Choose **Install → Add from folder** and select the unzipped folder.
3. Assign a global shortcut such as `⌘ ⇧ P` to **Search Prompts**. Allow Tinycast Accessibility access in macOS for direct paste.
4. Open the command. Press Return to create your first prompt, or choose **Import Prompts** from `⌘ K`.

The prebuilt ZIP needs no Node.js. GitHub's automatic source archives require a build. To update a folder install, export a backup and install the new folder over the existing version. Uninstalling removes the extension's local data.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| Return | Paste the selected prompt |
| ⌘ Return | Copy the selected prompt |
| ⌘ N | Create a prompt |
| ⌘ E | Edit the selected prompt |
| ⌘ D | Toggle favorite |
| ⌃ X | Delete with confirmation |
| ⌘ K | Open actions, including import and export |

Separate tags with commas. Copy and paste use the original text, including line breaks and literal placeholders like `{clipboard}`. Preview escapes standalone image markup to avoid automatic image requests. The usage counter records copy and paste requests, even if the destination app blocks the paste.

## Optional GitHub Gist sync

Use **Export Library** to make a backup before your first sync.

1. Install [GitHub CLI](https://cli.github.com/) on each Mac. Sign in to the same account with `gh auth login --hostname github.com --scopes gist`. If already signed in without Gist access, run `gh auth refresh -h github.com -s gist`.
2. On the Mac with your prompts, open **Search Prompts → ⌘ K → Sync with GitHub Gist**. Leave **Gist ID** blank to create a secret Gist. Choose **Review Sync**, check the account and change counts, then select **Sync**.
3. Reopen the sync form and copy the saved ID into the same field on your other Mac. Use the ID alone without the URL. Clearing the field creates another Gist.
4. Repeat the sync action whenever you want to exchange changes. Finish syncing one Mac before starting the other to avoid concurrent writes. If the network drops during upload, check GitHub before retrying.

Only secret Gists owned by the active GitHub account are accepted. The file `tinycast-prompt-library.json` is limited to 1 MB and contains IDs, titles, text, tags and favorites. Usage stays on each Mac. The extension uses GitHub CLI for authentication and remembers the last Gist ID and per-prompt hashes locally.

The first sync merges both collections by ID. Subsequent syncs propagate edits and deletions. If both copies changed, the Gist version keeps the original ID and the local version gets a `(local copy)` suffix. An edit wins over a deletion. Use **Import Prompts** for an additive import without syncing deletions.

**Anyone with a [secret Gist](https://docs.github.com/en/get-started/writing-on-github/editing-and-sharing-content-with-gists/creating-gists) URL can read its content and revision history.** Old versions can retain deleted prompts. Keep secrets and sensitive information out of synced prompts.

## Backups and sharing

**Export Library** writes a new timestamped JSON file to your chosen folder. **Import Prompts** adds new IDs, skips IDs already on this Mac and rejects the entire file if a record is invalid or an ID occurs twice in the file. The file and resulting library must each fit within 10 MiB.

A minimal import file looks like this.

```json
{
  "version": 1,
  "prompts": [
    {
      "id": "review-zh",
      "title": "Code review",
      "body": "請用繁體中文審查以下程式碼，先列出最可能影響使用者的問題。",
      "tags": ["review", "中文"]
    }
  ]
}
```

Use a unique string ID for each prompt. Optional fields include `tags`, `favorite` (boolean), `uses` (count) and `lastUsed` (Unix milliseconds).

The extension uses Tinycast LocalStorage. Local use requires no account. [Tinycast backups](https://tinycast.dev/docs/reference/backup/) omit extension data. Exports contain the entire library and usage history in plain text. Review files before sharing. Copied text can appear in clipboard history.

## Build from source

Use Node.js 24, npm and the macOS `zip` command. From the project root, run the following commands.

```sh
npm ci --ignore-scripts
npm run package
```

This runs TypeScript checks and unit tests, builds with the Raycast CLI and writes `dist/tinycast-prompt-library.zip`. For local development, `npm run build` produces the folder `dist/tinycast-prompt-library/` for Tinycast. Run `npm run test:runtime` on a Mac with Tinycast installed in `/Applications` to exercise the bundle with its JavaScript runtime and simulated host calls.

## Contributing

[Report a bug](https://github.com/keviswang/tinycast-prompt-library/issues/new) with your macOS and Tinycast versions, steps to reproduce, and the expected and actual results. Use fictional prompts. Keep tokens, Gist URLs and library backups out of public issues and pull requests.

For a pull request, include a test for changed behavior and run `npm run check`. For UI changes, describe what you tested in Tinycast.

[MIT License](LICENSE)
