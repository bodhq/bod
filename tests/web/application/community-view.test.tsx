import "@application/i18n";
import { schoolCommunityQuery } from "@application/module-library/queries";
import ModuleLibrary from "@application/module-library/views/ModuleLibrary";
import { useTranslation } from "@core/i18n/runtime";
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const data = vi.hoisted(() => ({ rows: [] as { key: string; label: string; value: string }[] }));

vi.mock("@application/module-library/hooks/useModuleLibrary", () => ({
  useModuleLibrary() {
    const { t } = useTranslation("library");
    return {
      t,
      catalog: { data: { core_version: "0.2.1" } },
      section: "community",
      sections: [{ value: "community", label: t("communityTab") }],
      schoolModules: data.rows,
      query: "",
      search: () => {},
    };
  },
}));

it("keeps the school view separate across sessions", () => {
  const first = schoolCommunityQuery(1);
  expect(first.queryKey).not.toEqual(schoolCommunityQuery(2).queryKey);
  expect(first.gcTime).toBe(0);
  expect(first.staleTime).toBe(0);
});

it("renders publisher text without mounting a remote and removes revoked rows", () => {
  const label = "<b>Knihovna</b>";
  data.rows = [{ key: "library", label, value: "1.2.0" }];
  const view = render(<ModuleLibrary />);
  expect(screen.getByText(label)).toBeTruthy();
  expect(screen.getByText("1.2.0")).toBeTruthy();
  expect(view.container.querySelector("script,iframe,a")).toBeNull();
  data.rows = [];
  view.rerender(<ModuleLibrary />);
  expect(screen.queryByText(label)).toBeNull();
});
