import type { MfaProofWritable } from "@bod/api-client";

import {
  zCompleteResetWritable,
  zLoginRequestWritable,
  zMfaProofWritable,
  zRequestReset,
} from "@bod/api-client/zod.gen";
import { z } from "zod";

import { i18n } from "../i18n/runtime";

const otp = zMfaProofWritable.shape.otp.unwrap().unwrap();
const recoveryCode = zMfaProofWritable.shape.recovery_code.unwrap().unwrap();
export const factorMaxLength = recoveryCode.maxLength ?? undefined;
const factor = z.union([otp, recoveryCode]);

export const validOtp = (value: string) => otp.safeParse(value).success;
export const validSecondFactor = (value: string) => factor.safeParse(value).success;

export const secondFactor = (value: string): Pick<MfaProofWritable, "otp" | "recovery_code"> =>
  !value ? {} : validOtp(value) ? { otp: value } : { recovery_code: value };

export function usernameMessages(schema = zLoginRequestWritable.shape.username) {
  const { minLength: min, maxLength: max } = schema;
  const format = i18n.t("auth.usernameFormat");
  return {
    required: i18n.t("auth.usernameRequired"),
    format,
    length: min === null || max === null ? format : i18n.t("auth.usernameInvalid", { min, max }),
  };
}

export function passwordMessages() {
  const max = zLoginRequestWritable.shape.password.maxLength;
  const required = i18n.t("auth.passwordRequired");
  return { required, length: max === null ? required : i18n.t("auth.passwordTooLong", { max }) };
}

export const loginSchema = zLoginRequestWritable.pick({ username: true, password: true }).extend({
  username: z.string().trim().toLowerCase().pipe(zLoginRequestWritable.shape.username),
  factor: z.string().trim().pipe(factor).optional(),
});

export type LoginFormData = z.infer<typeof loginSchema>;

const newPassword = zCompleteResetWritable.shape.new_password;
export const resetPasswordLimits = { min: newPassword.minLength, max: newPassword.maxLength };

export const resetRules = {
  email: (value: string) => zRequestReset.shape.email.safeParse(value.trim()).success,
  token: (value: string) => zCompleteResetWritable.shape.token.safeParse(value.trim()).success,
  password: {
    blank: (value: string) => !value || Boolean(value.trim()),
    length: (value: string) => newPassword.safeParse(value).success,
  },
  confirm: {
    required: (value: string) => !!value,
    matches: (value: string, fields: { password: string }) => value === fields.password,
  },
  factor: (value: string) => !value.trim() || validSecondFactor(value.trim()),
};
