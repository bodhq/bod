import type { ReactNode } from "react";

import { apiClient } from "@core/api/client";
import { RecordCatalogProvider } from "@core/records/catalog";
import "@modules/timetable/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup } from "@testing-library/react";
import { afterEach, expect, vi } from "vitest";

import { resources, workflows } from "../../fixtures/catalog";

const originalBase = apiClient.getConfig().baseUrl;
const unexpected: string[] = [];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: originalBase });
  expect(unexpected.splice(0)).toEqual([]);
});

export function readTimetable(routes: Record<string, (query: URLSearchParams) => unknown>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const calls: URL[] = [];
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("fetch", async (request: Request) => {
    const url = new URL(request.url);
    calls.push(url);
    const respond = routes[url.pathname];
    if (!respond || request.method !== "GET") {
      unexpected.push(`${request.method} ${url.pathname}`);
      return new Response(null, { status: 404 });
    }
    const data = await respond(url.searchParams);
    return data instanceof Response ? data : Response.json(data);
  });
  function wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <RecordCatalogProvider catalog={{ resources, workflows }}>{children}</RecordCatalogProvider>
      </QueryClientProvider>
    );
  }
  return { wrapper, calls };
}
