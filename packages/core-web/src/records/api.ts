import type { ResourceDefinition, Row } from "./types";

import { usersApiV1AdminUsersGet } from "@bod/api-client/sdk.gen";

import { apiClient } from "../api/client";
import { collectPages, PAGE_SIZE } from "../api/pagination";
import { apiData, apiVoid } from "../api/result";
import { i18n as moduleI18n } from "../i18n/runtime";

export const workspaceKey = ["module-records"];
export async function request<T>(
  method: "GET" | "POST" | "PATCH" | "PUT",
  url: string,
  options: { body?: Row; query?: Record<string, string | number>; signal?: AbortSignal } = {},
): Promise<T> {
  return apiData(
    await apiClient.request<Record<200, T>>({
      method,
      url,
      ...options,
      headers: options.body ? { "Content-Type": "application/json" } : undefined,
    }),
  );
}

export function resourcePath(resource: ResourceDefinition, row: Row): string {
  return resource.itemPath.replace(/\{([^}]+)\}/g, (_, key: string) => {
    const value = row[key];
    if (value === null || value === undefined || value === "")
      throw new Error(moduleI18n.t("core:copy.theRecordDoesNotHaveAComplete"));
    return encodeURIComponent(String(value));
  });
}
export function listRows(
  resource: ResourceDefinition,
  offset = 0,
  signal?: AbortSignal,
  filters: Record<string, string | number> = {},
) {
  return request<Row[]>("GET", resource.path, {
    query: { ...filters, offset, limit: PAGE_SIZE },
    signal,
  });
}
export async function removeRow(resource: ResourceDefinition, row: Row) {
  apiVoid(await apiClient.delete({ url: resourcePath(resource, row) }));
}
export function patchRow(resource: ResourceDefinition, row: Row, values: Row) {
  if (!resource.parsePatch) throw new Error(moduleI18n.t("core:copy.resourceReadOnly"));
  return request<Row>("PATCH", resourcePath(resource, row), {
    body: resource.parsePatch(resource.preparePatch?.(values, row) ?? values),
  });
}
export async function userOptions(offset: number, signal?: AbortSignal): Promise<Row[]> {
  return apiData(
    await usersApiV1AdminUsersGet({
      client: apiClient,
      query: { offset, limit: PAGE_SIZE },
      signal,
    }),
  );
}

export async function listAllRows(
  resource: ResourceDefinition,
  signal?: AbortSignal,
  filters: Record<string, string | number> = {},
) {
  return collectPages((offset) => listRows(resource, offset, signal, filters), signal);
}
