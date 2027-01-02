import { localizedApiError, parseApiError } from "@core/api/api-errors";
import { i18n } from "@core/i18n/runtime";
import { describe, expect, it } from "vitest";

it("retains conflict metadata and the original cause when translating a command failure", () => {
  const details = {
    code: "RESOURCE_CONFLICT",
    reason: "stale_record",
    status: 409,
    context: { revision: 12 },
  };
  const error = Object.assign(new Error("conflict"), details);
  const localized = localizedApiError(error, "Záznam byl změněn.");
  expect(localized).toMatchObject({ ...details, message: "Záznam byl změněn." });
  expect(localized.cause).toBe(error);
  expect(error.message).toBe("conflict");
});

describe("parseApiError", () => {
  it("explains the required invitation workflow without changing conflict metadata", async () => {
    const conflict = { code: "RESOURCE_CONFLICT", reason: "account_invitation_required" };
    const error = parseApiError({ error: { ...conflict, message: "Backend conflict" } }, 409);
    expect(error).toMatchObject({ ...conflict, status: 409 });
    expect(error.message).toContain("Vydat přístup");
    const language = i18n.language;
    try {
      await i18n.changeLanguage("en");
      expect(error.message).toContain("Issue access");
    } finally {
      await i18n.changeLanguage(language);
    }
    expect(parseApiError({ error: conflict }, 500).message).not.toContain("Vydat přístup");
  });

  it("localises known errors and preserves their error code", () => {
    const error = parseApiError({
      error: {
        code: "AUTH_UNAUTHENTICATED",
        message: "Backend session expired",
      },
    }) as Error & { code?: string };

    expect(error.message).toBe("Nejste přihlášeni.");
    expect(error.code).toBe("AUTH_UNAUTHENTICATED");
  });

  it("preserves HTTP status for global authentication handling", () => {
    const error = parseApiError({
      error: {
        code: "AUTH_UNAUTHENTICATED",
        message: "Authentication is required",
      },
      response: { status: 401 },
    }) as Error & { status?: number };

    expect(error.status).toBe(401);
  });

  it("includes backend validation details with their field locations", () => {
    const error = parseApiError({
      error: {
        code: "VALIDATION_ERROR",
        message: "Request validation failed",
        details: [
          {
            location: ["body", "username"],
            message: "String should match pattern",
            type: "string_pattern_mismatch",
          },
        ],
      },
    }) as Error & { code?: string };

    expect(error.message).toBe(
      "Neplatný formát odeslaných dat. — Uživatelské jméno: Zkontrolujte hodnotu tohoto pole.",
    );
    expect(error.code).toBe("VALIDATION_ERROR");
  });
});

it("does not use inherited object properties as error translations", () => {
  const error = parseApiError({ error: { code: "constructor" } });
  expect(error.message).toBe("Neočekávaná chyba při komunikaci se serverem.");
  expect(error).toMatchObject({ code: "constructor" });
});

it.each([
  { detail: "internal diagnostics" },
  { error: { code: "UPSTREAM_ERROR", message: "internal diagnostics" } },
  { detail: [{ msg: "internal diagnostics" }] },
])("keeps server diagnostics out of the visible message for %o", (payload) => {
  const error = parseApiError(payload, 503);
  expect(error.message).toBe(parseApiError({ error: { code: "INTERNAL_SERVER_ERROR" } }).message);
  expect(error.status).toBe(503);
});

it("retains actionable client errors and localized availability messages", () => {
  expect(parseApiError({ detail: "Neplatná učebna" }, 400).message).toBe("Neplatná učebna");
  const db = { error: { code: "DATABASE_UNAVAILABLE", message: "internal diagnostics" } };
  expect(parseApiError(db, 503).message).toBe(parseApiError(db).message);
});
