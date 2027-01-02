import "@application/i18n";
import { useCommunityModules } from "@application/module-library/hooks/useCommunityModules";
import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

vi.mock("@application/module-library/community.json", () => {
  const base = {
    id: "room_status",
    title: "Obsazenost učeben",
    publisher: "demo",
    core: "0.2.1",
    license: "MIT",
    web: true,
    requires: ["school"],
    status: "listed",
    permissions: { view: "Zobrazit", old: "Původní" },
  };
  return {
    default: {
      format: 1,
      revision: 5,
      releases: [
        { ...base, version: "1.9.0", status: "withdrawn" },
        { ...base, version: "1.8.0" },
        { ...base, version: "2.0.0", core: "0.3.0", permissions: {} },
        {
          ...base,
          version: "1.10.0",
          requires: ["timetable"],
          permissions: { view: "Číst", export: "Exportovat" },
        },
      ],
    },
  };
});

function library() {
  const { result } = renderHook(() => useCommunityModules("0.2.1", new Map(), (id) => id));
  const entry = () => result.current.entries.find((row) => row.value === "room_status");
  return {
    entry,
    details: () => Object.fromEntries(entry()?.details.map(({ key, value }) => [key, value]) ?? []),
    select: (version: string) =>
      act(() => result.current.chooseVersion({ id: "room_status", version })),
  };
}

it("compares the compatible release with its nearest lower version even when withdrawn", () => {
  const { entry, details } = library();
  expect(entry()).toMatchObject({ selectedVersion: "1.10.0", status: "listed" });
  expect(details()).toMatchObject({
    comparison: "Změny oproti verzi 1.9.0 (Staženo z nabídky)",
    addedPermissions: "Exportovat (export)",
    removedPermissions: "Původní (old)",
    renamedPermissions: "Z „Zobrazit“ na „Číst“ (view)",
    addedDependencies: "timetable",
    removedDependencies: "school",
  });
});

it("recomputes the comparison for each selection and omits it for the oldest version", () => {
  const { select, entry, details } = library();
  select("1.9.0");
  expect(entry()?.status).toBe("withdrawn");
  expect(details().comparison).toBe("Beze změn oproti verzi 1.8.0 (V registru)");
  expect(details()).not.toHaveProperty("addedPermissions");
  select("1.8.0");
  expect(details()).not.toHaveProperty("comparison");
  select("2.0.0");
  expect(details()).toMatchObject({
    permissions: "Žádná deklarovaná",
    removedPermissions: "Číst (view), Exportovat (export)",
  });
});
