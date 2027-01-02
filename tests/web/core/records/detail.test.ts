import { apiClient } from "@core/api/client";
import { recordQueries } from "@core/records/queries";
import { QueryClient } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";

import { getResource } from "../../fixtures/catalog";

const baseUrl = apiClient.getConfig().baseUrl;
afterEach(() => {
  apiClient.setConfig({ baseUrl });
  vi.unstubAllGlobals();
});

it.each([
  { parent_id: "other", student_id: "s" },
  { parent_id: "p", student_id: "other" },
  { parent_id: "p" },
])("rejects a mismatched composite key before caching a record (%o)", async (wrong) => {
  const client = new QueryClient();
  const expected = { parent_id: "p", student_id: "s" };
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(wrong))
    .mockResolvedValueOnce(Response.json(expected));
  vi.stubGlobal("fetch", fetch);
  const query = recordQueries.item(getResource("parent_students"), expected, true);
  await expect(client.fetchQuery(query)).rejects.toThrow(/záznam/i);
  expect(client.getQueryData(query.queryKey)).toBeUndefined();
  await expect(client.fetchQuery(query)).resolves.toEqual(expected);
  expect(client.getQueryData(query.queryKey)).toEqual(expected);
});
