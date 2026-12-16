export type Prompt = {
  id: string;
  title: string;
  body: string;
  tags: string[];
  favorite: boolean;
  lastUsed: number;
  uses: number;
};

export function parseTags(input: string) {
  const tags = input.split(/[,，]/).map((tag) => tag.trim());
  return [...new Set(tags.filter(Boolean))];
}

function nonempty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function decode(json: string): Prompt[] {
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error("Invalid JSON. Choose a Prompt Library backup.");
  }
  if (data?.version !== 1 || !Array.isArray(data.prompts)) {
    throw new Error("Expected a version 1 Prompt Library backup.");
  }
  const ids = new Set<string>();
  return data.prompts.map((item: unknown, i: number) => {
    const {
      id,
      title,
      body,
      tags = [],
      favorite = false,
      lastUsed = 0,
      uses = 0,
    } = (item ?? {}) as Partial<Prompt>;
    if (
      !nonempty(id) ||
      ids.has(id) ||
      !nonempty(title) ||
      !nonempty(body) ||
      !Array.isArray(tags) ||
      !tags.every((tag) => nonempty(tag) && !/[,，]/.test(tag)) ||
      typeof favorite !== "boolean" ||
      !Number.isSafeInteger(lastUsed) ||
      lastUsed < 0 ||
      !Number.isSafeInteger(uses) ||
      uses < 0
    ) {
      throw new Error(`Invalid prompt or duplicate ID at entry ${i + 1}.`);
    }
    ids.add(id);
    return { id, title: title.trim(), body, tags: parseTags(tags.join(",")), favorite, lastUsed, uses };
  });
}

export function encode(prompts: Prompt[]) {
  return JSON.stringify({ version: 1, prompts }, null, 2);
}

export function merge(current: Prompt[], incoming: Prompt[]) {
  const ids = new Set(current.map((p) => p.id));
  return current.concat(incoming.filter((p) => !ids.has(p.id)));
}

function normalize(text: string) {
  return text.normalize("NFKC").toLowerCase();
}

export function search(prompts: Prompt[], query: string, tag: string) {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  return prompts
    .filter((p) => {
      if (tag && !p.tags.includes(tag)) return false;
      if (!words.length) return true;
      const text = normalize([p.title, p.body, ...p.tags].join("\n"));
      return words.every((word) => text.includes(word));
    })
    .sort(
      (a, b) =>
        Number(b.favorite) - Number(a.favorite) || b.lastUsed - a.lastUsed || a.title.localeCompare(b.title)
    );
}
