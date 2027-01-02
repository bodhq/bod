import type { MessageView } from "@bod/api-client";

import {
  asContent,
  changeText,
  insertText,
  messageDraft,
  resolveMentions,
} from "@modules/communication/messages/mentions";
import { expect, it } from "vitest";

const people = new Map(
  ["jana", "druha"].map((id) => [
    id,
    {
      id,
      username: id,
      name: "Jana Nová",
      display_label: "Jana",
      handle: id,
      can_start_dm: true,
    },
  ]),
);
const mention = (user_id: string) => ({ type: "mention", user_id });

function edit(body: string, content: unknown[], ids: string[] = []) {
  return messageDraft(
    { body, content, mention_user_ids: ids } as MessageView,
    people,
    "Neznámý",
    "všichni",
  );
}

it.each([
  "mail@jana",
  "@jana.cz",
  "@Jana Nová",
  "@janax",
])("does not guess recipients for %s", (body) => {
  expect(edit(body, []).mentions).toEqual([]);
});

it("limits ambiguous legacy names to the original recipients", () => {
  const draft = edit("(@Jana Nová), @druha!", [], ["jana"]);
  expect(asContent(draft)).toEqual({
    mention_user_ids: ["jana"],
    content: [{ type: "text", text: "(" }, mention("jana"), { type: "text", text: "), @druha!" }],
  });
});

it.each([
  [0, "druha"],
  [10, "jana"],
] as const)("retains the correct identity when deleting at %i", (caret, id) => {
  const draft = edit("@Jana Nová @Jana Nová", [mention("jana"), mention("druha")]);
  const next = changeText(draft, "@Jana Nová", caret);
  expect(next.mentions).toEqual([{ id, start: 0, end: 10 }]);
});

it("round-trips group and personal mentions without expanding the audience", () => {
  const group = { type: "group", group_id: "class" };
  const parts = [group, mention("jana"), { type: "text", text: "!" }];
  const draft = edit(" @everyone  @JANA! ", parts);
  expect(draft.body).toBe(" @všichni  @JANA! ");
  expect(asContent(draft)).toEqual({
    content: [group, mention("jana"), { type: "text", text: "! " }],
    mention_user_ids: ["jana"],
  });
});

it("keeps unavailable users linked by id until the label is edited", () => {
  const draft = edit("@old", [mention("gone")]);
  expect(draft.body).toBe("@Neznámý");
  expect(asContent(draft).mention_user_ids).toEqual(["gone"]);
  expect(changeText(draft, "@Neznámá", 8).mentions).toEqual([]);
});

it("shifts existing ranges on insert, deduplicates recipients and removes broken boundaries", () => {
  const draft = insertText(edit("@jana", []), 0, 0, "@jana ", "jana");
  expect(resolveMentions(draft, people).mentions).toHaveLength(2);
  expect(asContent(draft)).toEqual({
    content: [mention("jana"), mention("jana")],
    mention_user_ids: ["jana"],
  });
  expect(insertText(draft, 5, 6, "").mentions).toEqual([]);
});
