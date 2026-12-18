import type {
  AuthSessionPublic,
  LoginRequestWritable,
  UserPublic,
} from "@bod/api-client/types.gen";
import type { ApiError } from "../api/api-errors";
import type { ApiRequestOptions } from "../api/client";

import {
  getSessionsApiV1AuthSessionsGet,
  loginApiV1AuthLoginPost,
  logoutApiV1AuthLogoutPost,
  meApiV1AuthMeGet,
  revokeSessionApiV1AuthSessionsSessionIdDelete,
  switchRoleApiV1AuthActiveRolePut,
} from "@bod/api-client/sdk.gen";

import { apiClient } from "../api/client";
import { apiData, apiVoid } from "../api/result";

export type User = UserPublic;

export async function login(
  username: string,
  password: string,
  factor: Pick<LoginRequestWritable, "otp" | "recovery_code"> = {},
): Promise<UserPublic> {
  return apiData(
    await loginApiV1AuthLoginPost({ client: apiClient, body: { username, password, ...factor } }),
  );
}

export async function getMe(options?: ApiRequestOptions): Promise<UserPublic> {
  return apiData(await meApiV1AuthMeGet({ ...options, client: apiClient }));
}

export async function logout(): Promise<void> {
  apiVoid(await logoutApiV1AuthLogoutPost({ client: apiClient }));
}

export type AuthSession = AuthSessionPublic;

export async function getSessions(options?: ApiRequestOptions): Promise<AuthSession[]> {
  return apiData(await getSessionsApiV1AuthSessionsGet({ ...options, client: apiClient }));
}

export async function revokeSession(sessionId: string): Promise<void> {
  apiVoid(
    await revokeSessionApiV1AuthSessionsSessionIdDelete({
      client: apiClient,
      path: { session_id: sessionId },
    }),
  );
}

export async function switchRole(roleCode: string): Promise<UserPublic> {
  return apiData(
    await switchRoleApiV1AuthActiveRolePut({ client: apiClient, body: { role_code: roleCode } }),
  );
}

export function isSecondFactorRequired(error: unknown): boolean {
  const failure = error as ApiError | null;
  return (
    failure?.code === "AUTH_INVALID_CREDENTIALS" && failure.reason === "auth_second_factor_required"
  );
}
