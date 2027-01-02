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
import { act, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import schema from "../../../apps/api/schema/openapi.json";
import { version } from "../../../apps/web/package.json";
import { activityResult } from "../fixtures/activities";
import { chatResult } from "../fixtures/chat";
import { formResult } from "../fixtures/forms";
import { planningResult } from "../fixtures/planning";
import { teachingResult } from "../fixtures/teaching";
import { mustExist } from "../must-exist";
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
// Core grants are defined separately from the module manifests in bod_core/access/catalog.py.
const permissions = [
  "people.manage",
  "accounts.issue",
  "accounts.roles.assign",
  "users.manage",
  "roles.manage",
  "audit.read",
  "profile.self.read",
  "profile.self.update",
  ...manifests.flatMap((m) => Object.keys(m.permissions ?? {})),
];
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
const workspaces = routes.flatMap(({ url, component }) =>
  new URL(url, location.origin).searchParams.get("step") === "versions"
    ? ["history", "generate", "compare", "analysis"].map((workspace) => ({
        url: url + "&workspace=" + workspace,
        component,
        workspace,
      }))
    : [],
);
const detailCases: Record<string, [string, string][]> = {
  "/app/school": [
    ["schoolArea=people&adminSection=people&person=t", "Postavení ve škole"],
    ["schoolArea=people&adminSection=people&person=p", "Otevřít matriku"],
    ["schoolArea=people&adminSection=people&person=new", "Nového žáka založte"],
    ["evidence=classes&record=a&fromPlan=plan", "Jan Malý"],
    ["evidence=teaching_groups&groupClass=a&planningGroup=g", "2.A"],
    ["evidence=registry_students&record=student", "Jan Malý"],
  ],
  "/app/reservations": [
    ["bookingView=series&series=group", "Pokusy"],
    ["bookingView=series&series=group&occurrence=slot", "Pokusy"],
  ],
  "/app/grading": [
    ["area=book&group=g&subject=s&grade=mark", "Pozor na čárky"],
    ["area=assessments&assessment=dictation", "Diktát"],
  ],
  "/app/classbook": [
    ["view=lessons&den=2026-10-12&hodina=entry", "Slovní druhy"],
    ["view=students&student=p", "Jan Malý"],
  ],
  "/app/calendar": [["month=2099-05", "Den vědy"]],
  "/app/communication": [
    ["pane=teams&team=reading&teamView=members", "Eva Bílá"],
    ["pane=teams&team=reading&teamView=history", "Žádné změny přístupu"],
    ["pane=teams&team=reading&teamView=settings", "Archivovat tým"],
    ["pane=teams&team=reading&teamView=owners", "Přidat vlastníka"],
    ["pane=teams&team=reading&teamView=books", "Vlastníci týmu mají vždy plný přístup."],
    ["pane=teams&team=reading&create=channel", "Název kanálu"],
    ["pane=teams&create=team", "Základ"],
    ["search=author:eva", "Čtení na prázdniny"],
    ["conversation=club&panel=closed", "Kde se sejdeme?"],
    ["conversation=club&panel=settings", "Připnout chat"],
    ["conversation=club&panel=members", "Eva Bílá"],
    ["conversation=club&panel=files", "Četba.pdf"],
    ["conversation=club&panel=pins", "Kde se sejdeme?"],
  ],
  "/app/forms": [
    ["form=survey&formTab=responses", "Vystoupíme v Kolíně"],
    ["form=survey&formTab=people", "Eva Hájková"],
    ["form=survey&formTab=questions", "Poznámka pro doprovod"],
    ["form=survey&formTab=settings", "Vazby formuláře"],
    ["form=inbox&formTab=mine", "Poznámka pro doprovod"],
    ["form=draft&formTab=settings", "Upravit koncept"],
  ],
  "/app/assignments": [
    ["assignmentArea=assignments&assignment=task", "Popište hlavní postavu."],
    ["assignmentArea=assignments&assignment=task&assignmentTab=progress", "Eva Malá"],
    ["assignmentArea=quizzes&activity=quiz", "Vyjmenovaná slova"],
    ["assignmentArea=live&liveSession=round", "Které slovo je sloveso?"],
  ],
};
const details = routes.flatMap(({ url, component }) =>
  (detailCases[url] ?? []).map(([query, expected]) => ({
    url: url + "?" + query,
    component,
    expected,
  })),
);
for (const mode of ["unavailable", "empty", "populated"] as const) {
  const screens = mode === "populated" ? [...routes, ...workspaces, ...details] : routes;
  it.each(screens)(`renders $url when the API is ${mode}`, async ({ url, component: View }) => {
    const missing = new Set<string>();
    history.replaceState(null, "", url);
    apiClient.setConfig({ baseUrl: "http://api:8000" });
    useAuthStore.setState({
      user: { id: "viewer", username: "spravce", active_role: "admin", permissions } as User,
    });
    const calls: string[] = [];
    let available = mode !== "unavailable";
    vi.stubGlobal("fetch", async (request: Request) => {
      calls.push(request.method);
      if (available) {
        const url = new URL(request.url);
        const activity = mode === "populated" ? activityResult(url) : undefined;
        if (activity !== undefined) return Response.json(activity);
        if (mode === "populated") {
          const result = teachingResult(url) ?? chatResult(url) ?? formResult(url);
          if (result !== undefined) return Response.json(result);
        }
        const data = (mode === "populated" ? planningResult(url) : undefined) ?? emptyResult(url);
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
    // Recovery may mount a lazy workspace for the first time, just like initial navigation.
    const screenWait = {
      timeout: 4000,
      onTimeout: (error: Error) => new Error(`${url}: ${error.message.slice(0, 150)}`),
    };
    await waitFor(() => {
      expect(container.querySelector(".ui-loading")).toBeNull();
      if (mode === "unavailable") expect(container.querySelector("[role=alert]")).toBeTruthy();
      else expect(container.textContent?.trim()).toBeTruthy();
      expect(client.isFetching()).toBe(0);
    }, screenWait);
    expect(container.textContent).not.toContain("private-error-detail");
    const retry = within(container).queryAllByRole("button", { name: "Zkusit znovu" })[0];
    expect([...missing]).toEqual([]);
    const workspace = new URL(url, location.origin).searchParams.get("workspace");
    if (workspace)
      expect(container.querySelector("[data-workspace]")).toHaveAttribute(
        "data-workspace",
        workspace,
      );
    const detail = details.find((item) => item.url === url);
    if (mode === "populated" && detail) {
      if (url.includes("adminSection=people&person=t")) {
        const page = within(document.body);
        fireEvent.click(await page.findByRole("button", { name: "Školní role" }));
        const teacher = await page.findByRole("checkbox", { name: "Učitel" });
        expect(teacher).toBeChecked();
        fireEvent.click(teacher);
        expect(teacher).not.toBeChecked();
      }
      if (url.includes("evidence=classes&record=a")) {
        const page = within(document.body);
        const search = await page.findByLabelText("Najít žáka");
        fireEvent.change(search, { target: { value: "nenalezen" } });
        fireEvent.click(await page.findByRole("button", { name: "Zobrazit celou třídu" }));
        expect(search).toHaveValue("");
        fireEvent.click(page.getByRole("button", { name: "Přidat žáky do třídy" }));
        expect(await page.findByText("Eva Bílá")).toBeVisible();
      }
      if (url.includes("search=author:")) {
        const panel = within(container);
        await waitFor(() => expect(container).toHaveTextContent(detail.expected));
        fireEvent.click(panel.getByRole("button", { name: "Filtry zpráv" }));
        fireEvent.click(panel.getByRole("radio", { name: "S přílohou" }));
        expect(await panel.findByText("Žádné zprávy neodpovídají hledání")).toBeVisible();
        fireEvent.click(panel.getByRole("radio", { name: "Bez příloh" }));
        await waitFor(() => expect(container).toHaveTextContent(detail.expected));
        fireEvent.click(panel.getByRole("button", { name: "Zrušit filtry" }));
        const search = panel.getByRole("searchbox", { name: "Hledat zprávy" });
        fireEvent.change(search, { target: { value: "nenalezeno" } });
        fireEvent.submit(mustExist(search.closest("form")));
        expect(await panel.findByText("Žádné zprávy neodpovídají hledání")).toBeVisible();
        fireEvent.change(search, { target: { value: "prázdniny" } });
      }
      if (url.includes("form=draft")) {
        fireEvent.click(
          await within(document.body).findByRole("button", { name: detail.expected }),
        );
        const editor = within(
          await within(document.body).findByRole("dialog", { name: detail.expected }),
        );
        expect(editor.getByDisplayValue("Doprava")).toBeVisible();
        for (const label of [
          "Kam půjdeme?",
          "Oběd",
          "Počet osob",
          "Den odjezdu",
          "Jak se těšíte?",
        ]) {
          const option = mustExist(editor.getByText(label).closest("button"));
          option.scrollIntoView = vi.fn();
          fireEvent.click(option);
          await waitFor(() =>
            expect(option.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" }),
          );
          expect(editor.getByDisplayValue(label)).toBeVisible();
        }
      } else if (url.includes("liveSession=")) {
        fireEvent.click(
          await within(document.body).findByRole("button", { name: "Ukázat odpovědi" }),
        );
      }
      if (url.includes("form=draft")) {
        expect(within(document.body).getByDisplayValue("Dobré")).toBeVisible();
      } else if (url.includes("hodina=entry")) {
        expect(await within(document.body).findByDisplayValue(detail.expected)).toBeVisible();
      } else if (url.includes("month=2099")) {
        fireEvent.click(
          await within(container).findByRole("button", { name: /Termíny a příjemci/ }),
        );
        expect(await within(document.body).findByRole("dialog")).toHaveTextContent(detail.expected);
      } else if (url.includes("activity=quiz")) {
        expect(
          await within(document.body).findByRole("dialog", { name: detail.expected }),
        ).toBeVisible();
      } else {
        await waitFor(() => expect(document.body.textContent).toContain(detail.expected));
      }
      expect(document.body.querySelector("[role=alert]")).toBeNull();
    } else if (mode !== "unavailable") {
      expect(container.querySelector("[role=alert]")).toBeNull();
      if (mode === "populated" && url.endsWith("adminSection=people")) {
        const page = within(document.body);
        fireEvent.click(page.getByRole("checkbox", { name: /Vybrat načtené osoby/ }));
        fireEvent.click(page.getByRole("checkbox", { name: "Jan Malý" }));
        fireEvent.click(page.getByRole("button", { name: "Školní role (1)" }));
        const batch = within(await page.findByRole("dialog"));
        expect(batch.getByRole("button", { name: "Potvrdit změnu" })).toBeDisabled();
        expect(batch.getByText("Jana Nová")).toBeVisible();
        expect(batch.queryByText("Jan Malý")).toBeNull();
        fireEvent(page.getByRole("dialog"), new Event("cancel", { cancelable: true }));
        await waitFor(() => expect(page.queryByRole("dialog")).toBeNull());
      }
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
    } else {
      if (retry) {
        const beforeRetry = calls.length;
        fireEvent.click(retry);
        await waitFor(() => {
          expect(calls.length).toBeGreaterThan(beforeRetry);
          expect(client.isFetching()).toBe(0);
          expect(container.querySelector("[role=alert]")).toBeTruthy();
        });
        expect(container.textContent).not.toContain("private-error-detail");
      }
      // Refresh all active queries on the same mounted screen after service returns.
      const count = calls.length;
      available = true;
      await act(async () => {
        await client.refetchQueries({ type: "active" });
      });
      expect(calls.length).toBeGreaterThan(count);
    }
    await waitFor(() => {
      expect(client.isFetching()).toBe(0);
      expect(container.querySelector(".ui-loading, [role=alert]")).toBeNull();
      expect(container.textContent?.trim()).toBeTruthy();
    }, screenWait);
    expect([...missing]).toEqual([]);
    expect(
      client
        .getQueryCache()
        .findAll({ type: "active" })
        .filter((query) => query.state.status === "error")
        .map((query) => query.queryKey),
    ).toEqual([]);
    expect(container.textContent).not.toContain("private-error-detail");
    expect(calls.filter((m) => m !== "GET")).toEqual([]);
    expect(calls.length).toBeGreaterThan(0);
    client.clear();
  });
}
