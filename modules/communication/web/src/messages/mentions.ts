import type { ConversationParticipant, MessageView, SendMessage } from "@bod/api-client";
import type { Draft, Mention } from "./components/ChatSession";

export type MentionPerson = ConversationParticipant & { username?: string };
export type People = ReadonlyMap<string, MentionPerson>;

const boundary = /^(?:$|[\s,!?;:)\]}"'»…]|\.(?![\p{L}\p{N}]))/u;

// presne cele jmeno nebo dostupne prihlasovaci jmeno, nikdy ne odhad podle prezdivky
export function resolveMentions(draft: Draft, people: People): Draft {
  if (!draft.body.includes("@")) return draft;
  const mentions = [...draft.mentions];
  const text = draft.body.toLowerCase();
  for (const match of draft.body.matchAll(/(?:^|[\s([{"'„])@/gu)) {
    const start = match.index + match[0].length - 1;
    if (mentions.some((part) => start >= part.start && start < part.end)) continue;
    let found: Mention | undefined;
    let ambiguous = false;
    for (const { id, name, username } of people.values()) {
      for (const label of [username, name]) {
        if (!label || !text.startsWith(label.toLowerCase(), start + 1)) continue;
        const end = start + label.length + 1;
        if (!boundary.test(draft.body.slice(end)) || (found && end < found.end)) continue;
        ambiguous = found?.end === end && (ambiguous || found.id !== id);
        found = { id, start, end };
      }
    }
    if (found && !ambiguous) mentions.push(found);
  }
  return { ...draft, mentions: mentions.sort((a, b) => a.start - b.start) };
}

export function messageDraft(
  message: MessageView,
  people: People,
  unknown: string,
  groupLabel: string,
): Draft {
  const draft: Draft = { body: message.body, files: [], mentions: [] };
  if (!message.content?.length) {
    const ids = message.mention_user_ids;
    const available = ids?.length
      ? new Map([...people].filter(([id]) => ids.includes(id)))
      : people;
    return resolveMentions(draft, available);
  }
  // api neprijima samostatne bile znaky, mezery mezi zminkami jsou v puvodnim tele
  let body = "";
  let cursor = 0;
  let previousMention = false;
  for (const part of message.content) {
    if (part.type !== "text") {
      const gap = message.body.slice(cursor).match(/^\s+/u)?.[0] ?? "";
      if (previousMention || !body) {
        body += gap || (previousMention ? " " : "");
        cursor += gap.length;
      }
      if (part.type === "group") {
        const label = `@${groupLabel}`;
        draft.mentions.push({ group: part, start: body.length, end: body.length + label.length });
        body += label;
        cursor += message.body.slice(cursor).match(/^@[\p{L}\p{M}\p{N}_]+/u)?.[0].length ?? 0;
        previousMention = true;
        continue;
      }
      if (!part.user_id) continue;
      const person = people.get(part.user_id);
      // Celé jméno může začínat uživatelským jménem. Zachovej delší shodu.
      const label = [person?.username, person?.name]
        .sort((a, b) => (b?.length ?? 0) - (a?.length ?? 0))
        .find(
          (name) =>
            name &&
            message.body.slice(cursor, cursor + name.length + 1).toLowerCase() ===
              `@${name.toLowerCase()}` &&
            boundary.test(message.body.slice(cursor + name.length + 1)),
        );
      const value = label
        ? message.body.slice(cursor, cursor + label.length + 1)
        : `@${person?.name ?? unknown}`;
      draft.mentions.push({
        id: part.user_id,
        start: body.length,
        end: body.length + value.length,
      });
      body += value;
      cursor += value.length;
      previousMention = true;
    } else {
      body += part.text ?? "";
      cursor += part.text?.length ?? 0;
      previousMention = false;
    }
  }
  const tail = message.body.slice(cursor);
  draft.body = body + (tail.trim() ? "" : tail);
  return draft;
}

// zmena uvnitr jmena zrusi odkaz, jmena za upravou posuneme
export function changeText(draft: Draft, body: string, caret: number): Draft {
  const old = draft.body;
  if (!draft.mentions.length) return { ...draft, body };
  const delta = body.length - old.length;
  // pri smazani prvniho ze dvou stejnych jmen urcuje kurzor, ktere id zustane
  const limit = Math.min(caret, caret - delta);
  let prefix = 0;
  while (prefix < limit && old[prefix] === body[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < Math.min(old.length, body.length) - prefix &&
    old[old.length - 1 - suffix] === body[body.length - 1 - suffix]
  )
    suffix++;
  const mentions = draft.mentions.flatMap((part) => {
    if (part.end <= prefix) return [part];
    if (part.start >= old.length - suffix)
      return [{ ...part, start: part.start + delta, end: part.end + delta }];
    return [];
  });
  return {
    ...draft,
    body,
    mentions: mentions.filter(
      ({ start, end }) =>
        (!start || /[\s([{"'„]/u.test(body.charAt(start - 1))) && boundary.test(body.slice(end)),
    ),
  };
}

export function asContent({ body, mentions }: Pick<Draft, "body" | "mentions">) {
  const content: NonNullable<SendMessage["content"]> = [];
  const users = new Set<string>();
  let cursor = 0;
  for (const part of mentions) {
    const text = body.slice(cursor, part.start);
    if (text.trim()) content.push({ type: "text", text });
    if (part.group) content.push(part.group);
    else {
      content.push({ type: "mention", user_id: part.id });
      users.add(part.id);
    }
    cursor = part.end;
  }
  if (cursor && body.slice(cursor).trim()) content.push({ type: "text", text: body.slice(cursor) });
  return { content, mention_user_ids: [...users] };
}

export function insertText(draft: Draft, start: number, end: number, text: string, id?: string) {
  const next = changeText(
    draft,
    draft.body.slice(0, start) + text + draft.body.slice(end),
    start + text.length,
  );
  if (!id) return next;
  const kept = next.mentions.filter(
    (part) => part.end <= start || part.start >= start + text.length,
  );
  const mention: Mention = { id, start, end: start + text.trimEnd().length };
  return { ...next, mentions: [...kept, mention].sort((a, b) => a.start - b.start) };
}
