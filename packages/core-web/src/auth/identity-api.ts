import type {
  Accepted,
  CompleteResetWritable,
  MfaEnrollment,
  MfaProofWritable,
  MfaStatus,
  RecoveryCodes,
} from "@bod/api-client";

import { apiClient } from "../api/client";
import { apiVoid } from "../api/result";
import { request } from "../records/api";

async function complete(path: string, body: object) {
  apiVoid(
    await apiClient.post({
      url: `/api/v1/auth/${path}`,
      body,
      headers: { "Content-Type": "application/json" },
    }),
  );
}
export const identityApi = {
  status: (signal?: AbortSignal) => request<MfaStatus>("GET", "/api/v1/auth/mfa", { signal }),
  enroll: (body: MfaProofWritable) =>
    request<MfaEnrollment>("POST", "/api/v1/auth/mfa/enroll", { body }),
  confirm: (body: MfaProofWritable) =>
    request<RecoveryCodes>("POST", "/api/v1/auth/mfa/confirm", { body }),
  rotate: (body: MfaProofWritable) =>
    request<RecoveryCodes>("POST", "/api/v1/auth/mfa/recovery-codes", { body }),
  disable: (body: MfaProofWritable) => complete("mfa/disable", body),
  requestReset: (email: string) =>
    request<Accepted>("POST", "/api/v1/auth/password-reset/requests", { body: { email } }),
  reset: (body: CompleteResetWritable) => complete("password-reset/complete", body),
  activate: (body: CompleteResetWritable) => complete("activation/complete", body),
  requestContact: () =>
    request<Accepted>("POST", "/api/v1/auth/contact-verification/requests", { body: {} }),
  verifyContact: (token: string) => complete("contact-verification/complete", { token }),
};

export const secondFactor = (value: string): Pick<MfaProofWritable, "otp" | "recovery_code"> =>
  !value ? {} : /^\d{6}$/.test(value) ? { otp: value } : { recovery_code: value };
export const validSecondFactor = (value: string) =>
  /^\d{6}$/.test(value) || (value.length >= 16 && value.length <= 100);
