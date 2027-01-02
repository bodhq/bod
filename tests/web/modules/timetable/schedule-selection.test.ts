import { BrowserRouter } from "@core/routing";
import "@modules/timetable/i18n";
import {
  commonClassLabel,
  indexSchedule,
  lessonChanges,
  lessonMatcher,
  useScheduleEntities,
} from "@modules/timetable/schedule/entities";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { mustExist } from "../../must-exist";
import { extra, regular } from "./schedule-fixture";

describe("schedule selection and search", () => {
  const classes = [{ id: "c", name: "2.A" }];
  const lessons = [
    { ...regular, classes, group_source_class_id: "c" },
    { ...regular, group_id: "other", group_name: "10.A", teacher_id: "other", room_id: "gym" },
  ];
  const extras = [extra];
  const initialUrl = location.href;
  const saved = "bod:schedule:saved:test-owner";
  const recent = "bod:schedule:recent:test-owner";

  afterEach(() => {
    history.replaceState(null, "", initialUrl);
    localStorage.removeItem(saved);
    localStorage.removeItem(recent);
  });

  it("keeps unavailable deep links empty instead of showing an unrelated timetable", () => {
    history.replaceState(null, "", "/app/timetable?scheduleFor=room:missing");
    const { result } = renderHook(
      () => useScheduleEntities(lessons, true, "test-owner", "cs", extras, "t"),
      { wrapper: BrowserRouter },
    );
    expect(result.current).toMatchObject({ unavailable: true, visible: [] });
    expect(result.current.selected).toBeUndefined();
  });

  it("chooses a class, preserves other filters and caps deduplicated recent choices", async () => {
    history.replaceState(null, "", "/app/timetable?view=week");
    localStorage.setItem(saved, "broken");
    localStorage.setItem(recent, JSON.stringify(["a", 3, "b", "c", "class:c", "d", "e"]));
    const { result } = renderHook(
      () => useScheduleEntities(lessons, true, "test-owner", "cs", extras, "other"),
      { wrapper: BrowserRouter },
    );
    expect(result.current.saved).toEqual([]);
    expect(result.current.visible).toEqual([lessons[1]]);
    const item = result.current.options.find((option) => option.id === "class:c");
    if (!item) throw new Error("Missing class scope");
    act(() => result.current.choose(item));
    await waitFor(() => expect(result.current.scope).toBe("class:c"));
    expect(result.current.visible).toEqual([lessons[0]]);
    expect(new URLSearchParams(location.search).get("view")).toBe("week");
    expect(JSON.parse(localStorage.getItem(recent) ?? "null")).toEqual([
      "class:c",
      "a",
      "b",
      "c",
      "d",
    ]);
    act(() => result.current.toggle(item.id));
    expect(result.current.saved).toEqual([item.id]);
    act(() => result.current.toggle(item.id));
    expect(localStorage.getItem(saved)).toBe("[]");
  });

  it("groups parallel lessons in school time and sorts numbered groups naturally", () => {
    const { rows, dates } = indexSchedule(
      [mustExist(lessons[1]), extra, mustExist(lessons[0])],
      "cs",
    );
    expect(rows.get("2026-10-23:08:00:08:45")).toEqual(lessons);
    expect([...dates]).toEqual(["2026-10-23", "2026-10-26"]);
    expect(commonClassLabel([mustExist(lessons[0])])).toBe("2.A");
    expect(commonClassLabel([regular, { ...regular, group_name: "2.A / AJ" }])).toBe("2.A");
    expect(commonClassLabel([regular, mustExist(lessons[1])])).toBeUndefined();
  });

  it("distinguishes a changed room from a timezone offset and searches across fields", () => {
    expect(lessonChanges({ ...regular, starts_at: "2026-10-23T06:00:00Z" })).toEqual({
      teacher: false,
      room: true,
      time: false,
    });
    const unchanged = { ...regular, change_type: null, original_room_id: regular.room_id };
    const matches = lessonMatcher("cesky nova", true);
    expect(matches(unchanged)).toBe(false);
    expect(matches({ ...unchanged, unresolved_reasons: ["teacher_unavailable"] })).toBe(true);
    expect(matches(extra)).toBe(true);
    expect(lessonMatcher("101 jazyk")(regular)).toBe(true);
    expect(lessonMatcher("101 jazyk")(extra)).toBe(false);
  });
});
