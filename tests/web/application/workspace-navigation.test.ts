import { workspaceBreadcrumbs } from "@application/navigation";
import { pageBreadcrumbs } from "@core/shell/navigation";
import { classbookViews } from "@modules/classbook/workspace/navigation";
import { describe, expect, it } from "vitest";

import { modules, resources } from "../fixtures/catalog";

const all = () => true;

const trail = (path: string, query: string, can = all, role = "admin") =>
  workspaceBreadcrumbs(path, new URLSearchParams(query), resources, can, role, modules);

describe("workspace navigation", () => {
  it("keeps the full settings hierarchy with usable parent links", () => {
    expect(pageBreadcrumbs("/app/settings/security")).toEqual([
      { title: "Přehled", href: "/app" },
      { title: "Můj účet", href: "/app/settings" },
      { title: "Zabezpečení", href: "/app/settings/security" },
    ]);
  });
  it("includes the selected room screen and the nested detail section", () => {
    expect(trail("/app/rooms", "evidence=room_distance_models").map((item) => item.title)).toEqual([
      "Přesuny",
    ]);
    expect(trail("/app/rooms", "evidence=rooms&record=abc&section=groups")).toEqual([
      { title: "Přehled", href: "/app/rooms?evidence=rooms" },
      { title: "Detail učebny", href: "/app/rooms?evidence=rooms&record=abc" },
      { title: "Kmenové skupiny" },
    ]);
  });
  it("uses actual permitted resources rather than labels from arbitrary URL input", () => {
    expect(trail("/app/school", "evidence=rooms")).toEqual([]);
    expect(trail("/app/rooms", "evidence=rooms", () => false)).toEqual([]);
    expect(trail("/app/rooms", "evidence=unknown")).toEqual([]);
  });
  it("keeps timetable views, preparation steps and subsections in their actual order", () => {
    expect(trail("/app/timetable", "view=schedule").map((item) => item.title)).toEqual(["Rozvrh"]);
    expect(trail("/app/timetable", "view=manage&step=cycle").map((item) => item.title)).toEqual([
      "Tvorba rozvrhu",
      "Podklady",
      "Týdny výuky",
    ]);
    expect(trail("/app/timetable", "view=changes&changesTab=absences").at(-1)?.title).toBe(
      "Nepřítomnosti učitelů",
    );
    expect(trail("/app/timetable", "view=manage&evidence=teaching_cycle_steps").at(-1)?.title).toBe(
      "Týdny výuky",
    );
  });
  it("starts with preparation and keeps review distinct from editing", () => {
    expect(trail("/app/timetable", "view=manage").map((item) => item.title)).toEqual([
      "Tvorba rozvrhu",
      "Podklady pro rozvrh",
    ]);
    expect(trail("/app/timetable", "view=manage&step=review").at(-1)?.title).toBe(
      "Kontrola a zveřejnění",
    );
    expect(
      trail("/app/timetable", "view=changes&changesTab=lessons").map((item) => item.title),
    ).toEqual(["Suplování", "Hodiny a změny"]);
  });
  it("does not invent planning steps for a substitution-only role", () => {
    expect(
      trail(
        "/app/timetable",
        "evidence=lesson_changes",
        (permission) => permission === "timetable.substitute",
      ).map((item) => item.title),
    ).toEqual(["Suplování", "Hodiny a změny"]);
  });
  it("uses the same role-dependent classbook views as the page", () => {
    const student = (permission: string) => permission === "classbook.read";
    expect(
      trail("/app/classbook", "view=attendance", student, "student").map((item) => item.title),
    ).toEqual(["Přehled absence"]);
    expect(
      trail("/app/classbook", "view=manage", student, "student").map((item) => item.title),
    ).toEqual(["Přehled absence"]);
  });
});

it("keeps the decision workflow available to classbook managers with excuse permission", () => {
  expect(
    classbookViews((permission) =>
      ["classbook.manage", "attendance.excuse"].includes(permission),
    ).map((view) => view.id),
  ).toContain("decide");
  expect(
    classbookViews((permission) => permission === "classbook.manage").map((view) => view.id),
  ).not.toContain("decide");
});

it("requires a class or active delegation for the teacher inbox", () => {
  const can = (permission: string) => permission === "attendance.excuse";
  const hasInbox = (scope: "read" | "decide" | "none") =>
    classbookViews(can, "teacher", scope).some((view) => view.id === "decide");
  expect(hasInbox("none")).toBe(false);
  expect(hasInbox("read")).toBe(true);
  expect(hasInbox("decide")).toBe(true);
  expect(classbookViews(() => false, "teacher", "decide")).toEqual([]);
  expect(classbookViews(() => true, "parent", "decide").map((view) => view.id)).toEqual([
    "overview",
    "excuses",
  ]);
});
