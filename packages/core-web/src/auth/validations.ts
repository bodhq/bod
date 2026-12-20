import type { MfaProofWritable } from "@bod/api-client";

import {
  zCompleteResetWritable,
  zLoginRequestWritable,
  zMfaProofWritable,
  zRequestReset,
} from "@bod/api-client/zod.gen";
import { z } from "zod";

const otp = zMfaProofWritable.shape.otp.unwrap().unwrap();
const recoveryCode = zMfaProofWritable.shape.recovery_code.unwrap().unwrap();
export const factorMaxLength = recoveryCode.maxLength ?? undefined;
const factor = z.union([otp, recoveryCode]);

export const validOtp = (value: string) => otp.safeParse(value).success;
export const validSecondFactor = (value: string) => factor.safeParse(value).success;
export const secondFactor = (value: string): Pick<MfaProofWritable, "otp" | "recovery_code"> =>
  !value ? {} : validOtp(value) ? { otp: value } : { recovery_code: value };

export const loginSchema = zLoginRequestWritable.pick({ username: true, password: true }).extend({
  username: z.string().trim().toLowerCase().pipe(zLoginRequestWritable.shape.username),
  factor: z.string().trim().pipe(factor).optional(),
});

export type LoginFormData = z.infer<typeof loginSchema>;

export const resetRules = {
  email: (value: string) => zRequestReset.shape.email.safeParse(value.trim()).success,
  token: (value: string) => zCompleteResetWritable.shape.token.safeParse(value.trim()).success,
  password: {
    blank: (value: string) => !value || Boolean(value.trim()),
    length: (value: string) => zCompleteResetWritable.shape.new_password.safeParse(value).success,
  },
  confirm: (value: string, fields: { password: string }) => !!value && value === fields.password,
  factor: (value: string) => !value.trim() || validSecondFactor(value.trim()),
};
