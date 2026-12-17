import { i18n } from "../i18n/runtime";
import { parseApiError } from "./api-errors";

interface ApiResult<T> {
  data?: T;
  error?: unknown;
  request?: Request;
  response?: Response;
}

export function apiVoid(result: ApiResult<unknown>): void {
  if (result.error !== undefined) {
    if (result.request?.signal.aborted) throw result.request.signal.reason;
    if (
      result.error &&
      typeof result.error === "object" &&
      "name" in result.error &&
      result.error.name === "AbortError"
    ) {
      throw result.error;
    }
    throw parseApiError(result.error, result.response?.status);
  }
  if (!result.response) throw new Error(i18n.t("errors.noResponse"));
  if (!result.response.ok) throw parseApiError(undefined, result.response.status);
}

// null je platna odpoved jen u cest, kde ji pripousti kontrakt
export function apiNullableData<T>(result: ApiResult<T | null>): NonNullable<T> | null {
  if (result.data === null) {
    apiVoid(result);
    return null;
  }
  return apiData(result);
}

export function apiData<T>(result: ApiResult<T>): NonNullable<T> {
  apiVoid(result);
  if (
    result.data === undefined ||
    result.data === null ||
    result.response?.status === 204 ||
    result.response?.status === 205 ||
    result.response?.headers.get("Content-Length") === "0"
  ) {
    throw new Error(i18n.t("errors.noData"));
  }
  return result.data;
}
