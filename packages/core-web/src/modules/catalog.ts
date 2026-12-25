import { pluginCatalogApiV1SystemPluginsGet } from "@bod/api-client/sdk.gen";
import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";

import { apiClient } from "../api/client";
import { apiData } from "../api/result";

const catalog = z.object({
  core_version: z.string(),
  modules: z.array(
    z.object({
      id: z.string(),
      version: z.string(),
      title: z.string(),
      requires: z.array(z.string()),
      entry: z.string(),
      roles: z.record(z.string(), z.object({ title: z.string() })),
      role_contexts: z.record(z.string(), z.string()),
    }),
  ),
});

export type PluginCatalog = z.infer<typeof catalog>;

export const pluginCatalogQuery = queryOptions({
  queryKey: ["system", "plugins"],
  queryFn: async ({ signal }) =>
    catalog.parse(apiData(await pluginCatalogApiV1SystemPluginsGet({ client: apiClient, signal }))),
  staleTime: Infinity,
  gcTime: 0,
  retry: false,
  networkMode: "always",
});
