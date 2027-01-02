import type { ChannelRead, ScheduleLesson } from "@bod/api-client";
import type { User } from "@core/auth/api";
import type {
  ChannelChoiceProps,
  LessonChoiceProps,
} from "@modules/school/people/context-choice-contracts";

import { useAuthStore } from "@core/auth/store";
import { ExtensionProvider } from "@core/modules/extensions";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { TeachingContextForm } from "@modules/school/people/components/TeachingContextForm";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

const original = useAuthStore.getState().user;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: original });
});

const extensions = {
  "records.lesson-choice": ({ onChange, subjectId, groupIds }: LessonChoiceProps) => (
    <>
      <button
        type="button"
        onClick={() =>
          onChange({
            lesson_occurrence_id: "occurrence",
            timetable_entry_id: "do-not-send",
          } as ScheduleLesson)
        }
      >
        {subjectId} {groupIds?.join(",")}
      </button>
      <button
        type="button"
        onClick={() =>
          onChange({ timetable_entry_id: "entry", scheduled_date: "2026-12-01" } as ScheduleLesson)
        }
      >
        Scheduled
      </button>
    </>
  ),
  "records.channel-choice": ({ onChange }: ChannelChoiceProps) => (
    <button type="button" onClick={() => onChange({ id: "channel" } as ChannelRead)}>
      Channel
    </button>
  ),
};

it.each([
  { name: "Math A,B", expected: { lesson_occurrence_id: "occurrence" } },
  { name: "Channel", expected: { channel_id: "channel" } },
  { name: "Scheduled", expected: { timetable_entry_id: "entry", scheduled_date: "2026-12-01" } },
])("sends the original revision and a single reference for $name", async ({ name, expected }) => {
  const onSubmit = vi.fn(async () => undefined);
  const view = (revision: string) => (
    <ExtensionProvider value={extensions}>
      <ConfirmProvider>
        <TeachingContextForm
          title="Link"
          lessonLabel="Lesson"
          channelLabel="Team"
          requiredMessage="Choose"
          revision={revision}
          onSubmit={onSubmit}
          onClose={vi.fn()}
          submitLabel="Connect"
          groupIds={["A", "B"]}
          subjectId="Math"
        >
          Hint
        </TeachingContextForm>
      </ConfirmProvider>
    </ExtensionProvider>
  );
  useAuthStore.setState({
    user: {
      id: "teacher",
      permissions: name === "Channel" ? ["communication.use"] : ["timetable.read"],
    } as User,
  });
  const { rerender } = render(view("initial"));
  expect(
    screen.queryByRole("button", { name: name === "Channel" ? "Scheduled" : "Channel" }),
  ).toBeNull();
  const submit = screen.getByRole("button", { name: "Connect" });
  expect(submit).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name }));
  rerender(view("new"));
  fireEvent.click(screen.getByRole("button", { name: "Connect" }));
  await waitFor(() =>
    expect(onSubmit).toHaveBeenCalledWith({ expected_revision: "initial", ...expected }),
  );
});
