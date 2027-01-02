import type { CompleteResetWritable, MfaProofWritable } from "@bod/api-client";

import {
  activateAccountApiV1AuthActivationCompletePost as activateAccount,
  completeResetApiV1AuthPasswordResetCompletePost as completeReset,
  confirmMfaApiV1AuthMfaConfirmPost as confirmMfa,
  disableApiV1AuthMfaDisablePost as disableMfa,
  enrollApiV1AuthMfaEnrollPost as enrollMfa,
  mfaStatusApiV1AuthMfaGet as mfaStatus,
  requestResetApiV1AuthPasswordResetRequestsPost as requestReset,
  requestVerificationApiV1AuthContactVerificationRequestsPost as requestVerification,
  rotateRecoveryCodesApiV1AuthMfaRecoveryCodesPost as rotateRecoveryCodes,
  verifyContactApiV1AuthContactVerificationCompletePost as verifyContact,
} from "@bod/api-client/sdk.gen";

import { apiClient as client } from "../api/client";
import { apiData, apiVoid } from "../api/result";

export const identityApi = {
  status: async (signal?: AbortSignal) => apiData(await mfaStatus({ client, signal })),
  enroll: async (body: MfaProofWritable) => apiData(await enrollMfa({ client, body })),
  confirm: async (body: MfaProofWritable) => apiData(await confirmMfa({ client, body })),
  rotate: async (body: MfaProofWritable) => apiData(await rotateRecoveryCodes({ client, body })),
  disable: async (body: MfaProofWritable) => apiVoid(await disableMfa({ client, body })),
  requestReset: async (email: string) => apiData(await requestReset({ client, body: { email } })),
  reset: async (body: CompleteResetWritable) => apiVoid(await completeReset({ client, body })),
  activate: async (body: CompleteResetWritable) => apiVoid(await activateAccount({ client, body })),
  requestContact: async () => apiData(await requestVerification({ client })),
  verifyContact: async (token: string) => apiVoid(await verifyContact({ client, body: { token } })),
};
