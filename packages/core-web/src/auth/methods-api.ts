import type {
  AssistedRecoveryWritable,
  MfaProofWritable,
  PolicyChangeWritable,
  SchoolCallback,
  SchoolRedirect,
} from "@bod/api-client";

import {
  approveDeviceApiV1AuthMethodsDeviceApprovePost as approveDevice,
  changeLoginPolicyApiV1AuthMethodsPolicyRoleCodePut as changePolicy,
  deviceRequestApiV1AuthMethodsDeviceRequestPost as deviceRequest,
  deviceStatusApiV1AuthMethodsDeviceStatusPost as deviceStatus,
  emailLinkApiV1AuthMethodsEmailRequestPost as emailLink,
  finishLoginApiV1AuthMethodsFinishPost as finishLogin,
  keyChallengeApiV1AuthMethodsPasskeysChallengePost as keyChallenge,
  linkedMethodsApiV1AuthMethodsLinkedGet as linkedMethods,
  linkSchoolApiV1AuthMethodsSchoolLinkPost as linkSchool,
  loginHistoryApiV1AuthMethodsHistoryGet as loginHistory,
  loginMethodsApiV1AuthMethodsGet as loginMethods,
  readLoginPolicyApiV1AuthMethodsPolicyRoleCodeGet as readPolicy,
  recoverAccountApiV1AuthMethodsRecoveryUserIdPost as recoverAccount,
  registerKeyApiV1AuthMethodsPasskeysRegisterPost as registerKey,
  removeKeyApiV1AuthMethodsPasskeysKeyIdRemovePost as removeKey,
  setupKeyApiV1AuthMethodsPasskeysSetupPost as setupKey,
  setupSchoolApiV1AuthMethodsSchoolSetupPost as setupSchool,
  startSchoolApiV1AuthMethodsSchoolStartPost as startSchool,
  unlinkSchoolApiV1AuthMethodsSchoolUnlinkPost as unlinkSchool,
  verifyDeviceApiV1AuthMethodsDeviceVerifyPost as verifyDevice,
  verifyKeyApiV1AuthMethodsPasskeysVerifyPost as verifyKey,
  verifyLinkApiV1AuthMethodsEmailVerifyPost as verifyLink,
  verifySchoolApiV1AuthMethodsSchoolVerifyPost as verifySchool,
} from "@bod/api-client/sdk.gen";
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";

import { apiClient as client } from "../api/client";
import { apiData, apiVoid } from "../api/result";
import { secondFactor } from "./validations";

const redirectKey = "bod.school-login";

export function openSchool(redirect: SchoolRedirect) {
  sessionStorage.setItem(redirectKey, redirect.ticket);
  window.location.assign(redirect.url);
}

export function schoolCallback(search: string): SchoolCallback | null {
  const params = new URLSearchParams(search);
  const code = params.get("code");
  const state = params.get("state");
  const ticket = sessionStorage.getItem(redirectKey);
  return ticket && code && state ? { ticket, code, state } : null;
}

export function forgetSchool() {
  sessionStorage.removeItem(redirectKey);
}

export const methodsApi = {
  methods: async (signal?: AbortSignal) => apiData(await loginMethods({ client, signal })),
  linked: async (signal?: AbortSignal) => apiData(await linkedMethods({ client, signal })),
  history: async (signal?: AbortSignal) => apiData(await loginHistory({ client, signal })),
  policy: async (role_code: string, signal?: AbortSignal) =>
    apiData(await readPolicy({ client, signal, path: { role_code } })),
  savePolicy: async (role_code: string, body: PolicyChangeWritable) =>
    apiData(await changePolicy({ client, path: { role_code }, body })),
  recover: async (user_id: string, body: AssistedRecoveryWritable) =>
    apiData(await recoverAccount({ client, path: { user_id }, body })),
  async addKey(name: string, proof: MfaProofWritable) {
    const { options, ticket } = apiData(await setupKey({ client, body: { name, ...proof } }));
    const key = await startRegistration({ optionsJSON: JSON.parse(options) });
    return apiData(
      await registerKey({ client, body: { ticket, credential: JSON.stringify(key) } }),
    );
  },
  removeKey: async (id: string, body: MfaProofWritable) =>
    apiVoid(await removeKey({ client, path: { key_id: id }, body })),
  async passkey(signal?: AbortSignal) {
    const { options, ticket } = apiData(await keyChallenge({ client, signal }));
    signal?.throwIfAborted();
    const key = await startAuthentication({
      optionsJSON: JSON.parse(options),
      useBrowserAutofill: !!signal,
    });
    signal?.throwIfAborted();
    return apiData(
      await verifyKey({ client, signal, body: { ticket, credential: JSON.stringify(key) } }),
    );
  },
  startSchool: async () => openSchool(apiData(await startSchool({ client }))),
  setupSchool: async (body: MfaProofWritable) =>
    openSchool(apiData(await setupSchool({ client, body }))),
  verifySchool: async (body: SchoolCallback) => apiData(await verifySchool({ client, body })),
  linkSchool: async (body: SchoolCallback) => apiVoid(await linkSchool({ client, body })),
  unlinkSchool: async (body: MfaProofWritable) => apiVoid(await unlinkSchool({ client, body })),
  device: async (username: string) => apiData(await deviceRequest({ client, body: { username } })),
  approve: async (code: string, proof: MfaProofWritable) =>
    apiVoid(await approveDevice({ client, body: { code, ...proof } })),
  deviceApproved: async (ticket: string, signal: AbortSignal) =>
    apiData(await deviceStatus({ client, body: { ticket }, signal })),
  verifyDevice: async (ticket: string) => apiData(await verifyDevice({ client, body: { ticket } })),
  sendLink: async (email: string) => apiData(await emailLink({ client, body: { email } })),
  verifyLink: async (token: string) => apiData(await verifyLink({ client, body: { token } })),
  finish: async (ticket: string, factor = "") =>
    apiData(await finishLogin({ client, body: { ticket, ...secondFactor(factor) } })),
};
