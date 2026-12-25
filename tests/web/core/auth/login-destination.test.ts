import type { User } from "@core/auth/api";

import { authPaths, loginDestination } from "@core/auth/routes";
import { describe, expect, it } from "vitest";

const user = { id: "admin", must_change_password: false } as User;
const required = { ...user, mfa_setup_required: true };

describe("login destination", () => {
  it("changes the temporary password before enrolling a second factor", () => {
    expect(loginDestination({ ...required, must_change_password: true }, "/app")).toBe(
      authPaths.security,
    );
  });

  it("opens enrollment before returning to an administrative page", () => {
    expect(loginDestination(required, "/app/settings/access")).toBe(authPaths.mfa);
    expect(loginDestination(required)).toBe(authPaths.mfa);
  });

  it("keeps the original in-app destination when no setup is required", () => {
    const target = "/app/settings/security?section=devices#current";
    expect(loginDestination(user, target)).toBe(target);
    expect(loginDestination(user, "/application")).toBe(authPaths.home);
  });
});
