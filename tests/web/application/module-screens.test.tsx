import type {
  ActivityCatalogPage,
  ChangePage,
  FormFieldRules,
  LiveCatalogPage,
  PendingPage,
  SubstitutionWorkSummary,
} from "@bod/api-client/types.gen";
import type { FrontendModule } from "@bod/core";
import type { User } from "@core/auth/api";

import "@application/i18n";
import { collectModuleExtensions } from "@application/module-extensions";
import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { ExtensionProvider } from "@core/modules/extensions";
import { RecordCatalogProvider } from "@core/records/catalog";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import schema from "../../../apps/api/schema/openapi.json";
import { version } from "../../../apps/web/package.json";
import { render } from "../render";

const modules = Object.values(
  import.meta.glob<FrontendModule>("../../../modules/*/web/src/entry.tsx", {
    eager: true,
    import: "default",
  }),
);
const manifests = Object.values(
  import.meta.glob<{ permissions?: Record<string, string> }>("../../../modules/*/module.json", {
    eager: true,
    import: "default",
  }),
);
const permissions = manifests.flatMap((m) => Object.keys(m.permissions ?? {}));
const can = (permission: string) => permissions.includes(permission);
const catalog = {
  resources: modules.flatMap((m) => m.resources),
  workflows: modules.flatMap((m) => m.workflows),
};
const extensions = collectModuleExtensions(modules, { core_version: version, modules: [] });
const routes = modules.flatMap((m) =>
  m.pages.flatMap(({ path, component }) => {
    const sections = m.navigation.sections?.(can, "admin") ?? [];
    return [
      ...new Set([path, ...sections.map((s) => `${path}?${new URLSearchParams(s.query)}`)]),
    ].map((url) => ({ url, component }));
  }),
);
const listEndpoints = new Set(
  Object.entries(schema.paths).flatMap(([path, operations]) => {
    const op = operations as {
      get?: {
        responses?: Record<string, { content?: Record<string, { schema?: { type?: string } }> }>;
      };
    };
    return op.get?.responses?.["200"]?.content?.["application/json"]?.schema?.type === "array"
      ? [path]
      : [];
  }),
);
function emptyResult(url: URL) {
  if (listEndpoints.has(url.pathname)) return [];
  switch (url.pathname) {
    case "/api/v1/forms/field-rules":
      return {
        default_text_max_length: { text: 10000, short_text: 500, long_text: 10000 },
        default_max_files: 1,
        max_option_length: 1000,
        max_rating_label_length: 500,
        min_rating_labels: 2,
      } satisfies FormFieldRules;
    case "/api/v1/activities/catalog":
    case "/api/v1/activities/live/catalog":
      return { items: [], has_more: false, next_cursor: null } satisfies ActivityCatalogPage &
        LiveCatalogPage;
    case "/api/v1/communication/announcements/pending":
      return { items: [], next_before_sequence: null } satisfies PendingPage;
    case "/api/v1/communication/changes":
      return { changes: [], next_cursor: 0 } satisfies ChangePage;
    case "/api/v1/timetable/substitution-work":
      return {
        date_from: url.searchParams.get("date_from") ?? "",
        date_to: url.searchParams.get("date_to") ?? "",
        lessons: [],
        extra_lessons: [],
        unavailability: [],
        total_unavailability: 0,
        total_extra_lessons: 0,
        total_lessons: 0,
        limit: 20,
        offset: 0,
      } satisfies SubstitutionWorkSummary;
  }
}
const initialBase = apiClient.getConfig().baseUrl;
afterEach(() => {
  apiClient.setConfig({ baseUrl: initialBase });
  cleanup();
  vi.unstubAllGlobals();
  useAuthStore.setState({ user: null });
});
for (const mode of ["unavailable", "empty"] as const) {
  it.each(routes)(`renders $url when the API is ${mode}`, async ({ url, component: View }) => {
    const missing = new Set<string>();
    history.replaceState(null, "", url);
    apiClient.setConfig({ baseUrl: "http://api:8000" });
    useAuthStore.setState({
      user: { id: "viewer", username: "spravce", active_role: "admin", permissions } as User,
    });
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (request: Request) => {
      calls.push(request.method);
      if (mode === "empty") {
        const url = new URL(request.url);
        const data = emptyResult(url);
        if (data !== undefined) return Response.json(data);
        missing.add(url.pathname);
      }
      return Response.json({ detail: "private-error-detail" }, { status: 503 });
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={client}>
        <RecordCatalogProvider catalog={catalog}>
          <ExtensionProvider value={extensions}>
            <ConfirmProvider>
              <View />
            </ConfirmProvider>
          </ExtensionProvider>
        </RecordCatalogProvider>
      </QueryClientProvider>,
    );
    await waitFor(
      () => {
        expect(container.querySelector(".ui-loading")).toBeNull();
        if (mode === "unavailable") expect(container.querySelector("[role=alert]")).toBeTruthy();
        else expect(container.textContent?.trim()).toBeTruthy();
        expect(client.isFetching()).toBe(0);
      },
      { timeout: 4000, onTimeout: (error) => new Error(`${url}: ${error.message.slice(0, 150)}`) },
    );
    expect(container.textContent).not.toContain("private-error-detail");
    const retry = within(container).queryAllByRole("button", { name: "Zkusit znovu" })[0];
    expect([...missing]).toEqual([]);
    if (mode === "empty") {
      expect(container.querySelector("[role=alert]")).toBeNull();
      // Exercise creation from each toolbar without submitting a record.
      const actions = within(container)
        .queryAllByRole("button", {
          name: /^(Nov[áýé]|Vytvořit|Zadat|Přidat|Založit|Zaznamenat|Navrhnout|Rozdělit|Rezervovat)( |$)/,
        })
        .filter((button) => button.dataset.variant === "primary" && !button.matches(":disabled"));
      for (const action of actions) {
        fireEvent.click(action);
        const dialog = await within(document.body).findByRole("dialog");
        expect(dialog).toHaveAccessibleName();
        await waitFor(() => expect(client.isFetching()).toBe(0));
        expect([...missing]).toEqual([]);
        expect(within(dialog).queryByRole("alert")).toBeNull();
        fireEvent(dialog, new Event("cancel", { cancelable: true }));
        await waitFor(() => expect(dialog).not.toHaveAttribute("open"));
      }
      expect(
        client
          .getQueryCache()
          .findAll({ type: "active" })
          .filter((q) => q.state.status === "error")
          .map((q) => q.queryKey),
      ).toEqual([]);
    } else if (retry) {
      const count = calls.length;
      fireEvent.click(retry);
      await waitFor(() => {
        expect(calls.length).toBeGreaterThan(count);
        expect(client.isFetching()).toBe(0);
        expect(container.querySelector("[role=alert]")).toBeTruthy();
      });
    }
    expect(container.textContent).not.toContain("private-error-detail");
    expect(calls.filter((m) => m !== "GET")).toEqual([]);
    expect(calls.length).toBeGreaterThan(0);
    client.clear();
  });
}
