import type { ErrorCode as BackendErrorCode } from "@bod/api-client/types.gen";

import { i18n } from "../i18n/runtime";

export type ErrorCode = BackendErrorCode | "UNKNOWN_ERROR";

const errorKeys = {
  AUTH_INVALID_CREDENTIALS: "errors.AUTH_INVALID_CREDENTIALS",
  AUTH_ACCOUNT_LOCKED: "errors.AUTH_ACCOUNT_LOCKED",
  AUTH_UNAUTHENTICATED: "errors.AUTH_UNAUTHENTICATED",
  AUTH_LOGIN_UNAVAILABLE: "errors.AUTH_LOGIN_UNAVAILABLE",
  AUTH_SESSION_NOT_FOUND: "errors.AUTH_SESSION_NOT_FOUND",
  AUTH_FORBIDDEN: "errors.AUTH_FORBIDDEN",
  AUTH_PASSWORD_CHANGE_REQUIRED: "errors.AUTH_PASSWORD_CHANGE_REQUIRED",
  RESOURCE_NOT_FOUND: "errors.RESOURCE_NOT_FOUND",
  RESOURCE_CONFLICT: "errors.RESOURCE_CONFLICT",
  MEDIA_FILE_TOO_LARGE: "errors.MEDIA_FILE_TOO_LARGE",
  MEDIA_UNSUPPORTED_TYPE: "errors.MEDIA_UNSUPPORTED_TYPE",
  MEDIA_UNSAFE_ARCHIVE: "errors.MEDIA_UNSAFE_ARCHIVE",
  MEDIA_SCAN_REJECTED: "errors.MEDIA_SCAN_REJECTED",
  MEDIA_SCAN_UNAVAILABLE: "errors.MEDIA_SCAN_UNAVAILABLE",
  MEDIA_UNAVAILABLE: "errors.MEDIA_UNAVAILABLE",
  DATABASE_UNAVAILABLE: "errors.DATABASE_UNAVAILABLE",
  INTERNAL_SERVER_ERROR: "errors.INTERNAL_SERVER_ERROR",
  VALIDATION_ERROR: "errors.VALIDATION_ERROR",
  UNKNOWN_ERROR: "errors.UNKNOWN_ERROR",
} as const satisfies Record<ErrorCode, string>;
const translated = (code: ErrorCode) => i18n.t(errorKeys[code]);

export type ApiError = Error & {
  code?: string;
  status?: number;
  reason?: string;
  context?: Record<string, unknown>;
};

export function localizedApiError(cause: ApiError, message: string): ApiError {
  const { code, reason, context, status } = cause;
  return Object.assign(new Error(message, { cause }), { code, reason, context, status });
}

export function isUncertainCommandError(error: unknown): boolean {
  const failure = error as ApiError | null;
  return !!failure && (!failure.status || failure.status === 408 || failure.status >= 500);
}

function makeApiError(
  message: string | (() => string),
  source: unknown,
  code?: string,
  httpStatus?: number,
): ApiError {
  const value = source && typeof source === "object" ? (source as Record<string, unknown>) : {};
  const response =
    value.response && typeof value.response === "object"
      ? (value.response as Record<string, unknown>)
      : undefined;
  const status =
    httpStatus ??
    (typeof value.status === "number"
      ? value.status
      : typeof response?.status === "number"
        ? response.status
        : undefined);
  const detail =
    value.error && typeof value.error === "object"
      ? (value.error as Record<string, unknown>)
      : value;
  // Unexpected server failures may include internal diagnostics in the response.
  if (status && status >= 500 && typeof message === "string")
    message = () => translated("INTERNAL_SERVER_ERROR");
  else if (status === 409 && detail.reason === "account_invitation_required")
    message = () => i18n.t("access.invitationRequired");
  else if (detail.reason === "account_activation_required")
    message = () => i18n.t("profile.activationRequired");
  const result = Object.assign(
    new Error(
      typeof message === "function" ? message() : message,
      source instanceof Error ? { cause: source } : undefined,
    ),
    {
      ...(code ? { code } : {}),
      ...(typeof detail.reason === "string" ? { reason: detail.reason } : {}),
      ...(detail.context && typeof detail.context === "object" && !Array.isArray(detail.context)
        ? { context: detail.context as Record<string, unknown> }
        : {}),
      ...(status ? { status } : {}),
    },
  );
  if (typeof message === "function") Object.defineProperty(result, "message", { get: message });
  return result;
}

export function isUnauthenticated(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const value = error as ApiError & { response?: { status?: number } };
  return (
    value.code === "AUTH_UNAUTHENTICATED" ||
    (!value.code && (value.status ?? value.response?.status) === 401)
  );
}

/**
 * Centrální parser pro všechny chyby vrácené z @bod/api-client.
 * Zajišťuje standardizovaný formát chyb napříč celou aplikací.
 */
export function parseApiError(error: unknown, status?: number): ApiError {
  const makeError = (message: string | (() => string), code?: string) =>
    makeApiError(message, error, code, status);
  // Ochrana před podivnými objekty
  if (!error || typeof error !== "object") {
    return makeError(() => translated("UNKNOWN_ERROR"));
  }

  const payload = error as Record<string, unknown>;

  // Backend contract: { error: { code, message } }
  const structuredError = payload.error;
  if (structuredError && typeof structuredError === "object") {
    const structured = structuredError as Record<string, unknown>;
    const code = structured.code;
    const message = structured.message;
    if (
      code === "VALIDATION_ERROR" &&
      typeof message === "string" &&
      message !== "Request validation failed" &&
      !Array.isArray(structured.details)
    )
      return makeError(message, code);
    if (
      typeof code === "string" &&
      Object.hasOwn(errorKeys, code) &&
      !["RESOURCE_CONFLICT", "RESOURCE_NOT_FOUND"].includes(code)
    ) {
      return makeError(() => {
        const heading = translated(code as ErrorCode);
        if (code !== "VALIDATION_ERROR" || !Array.isArray(structured.details)) return heading;
        const details = structured.details.flatMap((detail) => {
          if (!detail || typeof detail !== "object") return [];
          const issue = detail as Record<string, unknown>;
          const location = Array.isArray(issue.location) ? issue.location : [];
          const field = location
            .filter(
              (part) =>
                (typeof part === "string" || typeof part === "number") &&
                !["body", "query", "path", "header"].includes(String(part)),
            )
            .join(".");
          const label = field === "username" ? i18n.t("auth.username") : field;
          const description = i18n.t(
            issue.type === "missing" ? "errors.required" : "errors.invalid",
          );
          return [label ? `${label}: ${description}` : description];
        });
        return details.length ? `${heading} — ${details.join("; ")}` : heading;
      }, code);
    }
    if (typeof message === "string" && message.trim())
      return makeError(message, typeof code === "string" ? code : undefined);
    if (typeof code === "string" && Object.hasOwn(errorKeys, code)) {
      return makeError(() => translated(code as ErrorCode), code);
    }
    return makeError(
      () => translated("UNKNOWN_ERROR"),
      typeof code === "string" ? code : undefined,
    );
  }

  // 2. Současný (legacy) FastAPI formát: { detail: "..." }
  const detail = payload.detail;
  if (typeof detail === "string") {
    // Compatibility mapping for older backend responses.
    if (
      detail.includes("Invalid email or password") ||
      detail.includes("Invalid username or password")
    ) {
      return makeError(() => translated("AUTH_INVALID_CREDENTIALS"), "AUTH_INVALID_CREDENTIALS");
    }
    // Pokud nemáme mapování, vrátíme surový anglický text od FastAPI
    return makeError(detail);
  }

  // 3. Pydantic formát pro validační chyby (422 Unprocessable Entity): { detail: [{ loc: [...], msg: "..." }] }
  if (Array.isArray(detail)) {
    const firstMessage = detail.find(
      (item): item is { msg: string } =>
        typeof item === "object" && item !== null && "msg" in item && typeof item.msg === "string",
    )?.msg;
    if (firstMessage) return makeError(firstMessage, "VALIDATION_ERROR");
    return makeError(() => translated("VALIDATION_ERROR"), "VALIDATION_ERROR");
  }

  // Fallback
  return makeError(() => translated("UNKNOWN_ERROR"));
}
