import type { PageCommand } from "./commands";

import { searchText, textMatcher } from "../search";

export type CommandItem = PageCommand & { sections?: CommandGroup[] };
export type CommandGroup = { title: string; items: CommandItem[] };

export function groupCommands(items: (CommandItem & { group?: string })[], fallback: string) {
  const groups = new Map<string, CommandItem[]>();
  for (const item of items) {
    const title = item.group ?? fallback;
    const list = groups.get(title) ?? [];
    list.push(item);
    groups.set(title, list);
  }
  return Array.from(groups, ([title, items]) => ({ title, items }));
}

// pri psani preskoc mezikroky. presny nazev ma prednost pred shodou v cele ceste.
export function commandResults(
  groups: CommandGroup[],
  scope: CommandItem | undefined,
  query: string,
) {
  const base = scope?.sections ?? groups;
  const term = searchText(query);
  if (!term) return base;
  const terms = term.split(/\s+/);
  const matches = textMatcher(term, "words");
  const hits: { item: CommandItem; group: string; score: number }[] = [];
  function collect(list: CommandGroup[], parent?: string) {
    for (const group of list) {
      const path =
        parent && parent !== group.title ? [parent, group.title].join(" / ") : group.title;
      for (const item of group.items) {
        const title = searchText(item.title);
        if (matches(path, title)) {
          hits.push({
            item: { ...item, sections: undefined },
            group: path,
            score:
              title === term
                ? 0
                : title.startsWith(term)
                  ? 1
                  : matches(title)
                    ? 2
                    : terms.includes(title)
                      ? 3
                      : terms.some((word) => title.startsWith(word))
                        ? 4
                        : 5,
          });
        }
        if (item.sections) collect(item.sections, item.title);
      }
    }
  }
  collect(base, scope?.title);
  const seen = new Set<string>();
  return groupCommands(
    hits
      .sort((a, b) => a.score - b.score)
      .flatMap(({ item, group }) => {
        if (seen.has(item.id)) return [];
        seen.add(item.id);
        return [{ ...item, group }];
      }),
    "",
  );
}
