import { zSearchPeopleApiV1SchoolPeopleGetQuery as directory } from "@bod/api-client/zod.gen";
import { apiClient } from "@core/api/client";
import "@modules/school/i18n";
import { PeopleView } from "@modules/school/people/views/PeopleView";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";

const baseUrl = apiClient.getConfig().baseUrl;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl });
});

it("allows a full directory query and sends it intact to the school search", async () => {
  const requests: URL[] = [];
  vi.stubGlobal("fetch", async (request: Request) => {
    requests.push(new URL(request.url));
    return Response.json([]);
  });
  mountWorkspace(<PeopleView />);
  const field = screen.getByRole("searchbox");
  const limit = mustExist(directory.shape.q.unwrap().unwrap().maxLength);
  const query = "Ž".repeat(limit);
  expect(field).toHaveAttribute("maxlength", String(limit));
  fireEvent.change(field, { target: { value: query } });
  await waitFor(() => {
    const url = mustExist(requests.at(-1));
    expect(url.pathname).toBe("/api/v1/school/people");
    expect(url.searchParams.get("purpose")).toBe("people");
    expect(url.searchParams.get("q")).toBe(query);
  });
});
