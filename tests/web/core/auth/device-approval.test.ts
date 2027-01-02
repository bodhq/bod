import { deviceApprovalUrl, readDeviceCode } from "@core/auth/device-approval";
import { authPaths } from "@core/auth/routes";
import { expect, it } from "vitest";

it("keeps the approval code in the local security page fragment", () => {
  const code = "BCDE2345FG";
  const url = new URL(deviceApprovalUrl(code));
  expect(url.origin).toBe(window.location.origin);
  expect(url.pathname).toBe(authPaths.security);
  expect(url.search).toBe("");
  expect(readDeviceCode(url.hash)).toBe(code);
});

it.each([
  "",
  "#device=",
  "#device=short",
  "#device=ABCD012345",
  "#device=BCDE2345FG&device=BCDE2345FG",
  "#email-login=BCDE2345FG",
])("ignores an unrelated or invalid fragment %s", (fragment) => {
  expect(readDeviceCode(fragment)).toBeUndefined();
});
