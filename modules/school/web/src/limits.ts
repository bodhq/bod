import {
  zAccountChoice,
  zChangeStudentAccount,
  zConfirmInput,
  zConfirmRoleChanges,
  zCorrectStudentName,
  zCsvImportPreview,
  zIdentityValueWritable,
  zIncidentCreate,
  zInvitationsApiV1AccountsInvitationsGetQuery,
  zListStudentsApiV1RegistryStudentsGetQuery,
  zPreviewInput,
  zProfileSelection,
  zRecordAssessment,
  zRegistryStudentCreate,
  zRepairConfirm,
  zRevealIdentityWritable,
  zRoleChanges,
  zSearchPeopleApiV1SchoolPeopleGetQuery,
  zStudentAccountsApiV1RegistryReconciliationAccountsGetQuery,
  zStudyEventCreate,
} from "@bod/api-client/zod.gen";
import { requireValue } from "@bod/core";

export const schoolLimits = {
  peopleSearch: requireValue(
    zSearchPeopleApiV1SchoolPeopleGetQuery.shape.q.unwrap().unwrap().maxLength,
  ),
  incidentLocation: requireValue(zIncidentCreate.shape.location.maxLength),
  assessmentReason: requireValue(zRecordAssessment.shape.reason.maxLength),
  studyReason: requireValue(zStudyEventCreate.shape.reason_code.unwrap().unwrap().maxLength),
  studyField: requireValue(zStudyEventCreate.shape.field_code.unwrap().unwrap().maxLength),
  studyForm: requireValue(zStudyEventCreate.shape.form_code.unwrap().unwrap().maxLength),
  studySource: requireValue(zStudyEventCreate.shape.source_reference.unwrap().unwrap().maxLength),
  studyCorrection: requireValue(
    zStudyEventCreate.shape.correction_reason.unwrap().unwrap().maxLength,
  ),
  profileContent: requireValue(zProfileSelection.shape.content.maxLength),
  csvContent: requireValue(zCsvImportPreview.shape.content.maxLength),
  csvSource: requireValue(zCsvImportPreview.shape.source.maxLength),
  invitationSearch: requireValue(
    zInvitationsApiV1AccountsInvitationsGetQuery.shape.q.unwrap().unwrap().maxLength,
  ),
  studentSearch: requireValue(
    zListStudentsApiV1RegistryStudentsGetQuery.shape.q.unwrap().unwrap().maxLength,
  ),
  accountSearch: requireValue(
    zStudentAccountsApiV1RegistryReconciliationAccountsGetQuery.shape.search.unwrap().unwrap()
      .maxLength,
  ),
  reconcileReason: requireValue(zConfirmInput.shape.reason.maxLength),
  linkReason: requireValue(zChangeStudentAccount.shape.reason.maxLength),
  repairReason: requireValue(zRepairConfirm.shape.reason.maxLength),
  correctFirst: requireValue(zCorrectStudentName.shape.first_name.maxLength),
  correctLast: requireValue(zCorrectStudentName.shape.last_name.maxLength),
  createFirst: requireValue(zRegistryStudentCreate.shape.first_name.maxLength),
  createLast: requireValue(zRegistryStudentCreate.shape.last_name.maxLength),
  nameReason: requireValue(zCorrectStudentName.shape.reason.maxLength),
  username: requireValue(zAccountChoice.shape.username.maxLength),
  usernameMin: requireValue(zAccountChoice.shape.username.minLength),
  legalName: requireValue(zIdentityValueWritable.shape.value.unwrap().unwrap().maxLength),
  otp: requireValue(zRevealIdentityWritable.shape.otp.unwrap().unwrap().maxLength),
  reconcileAccounts: Math.min(
    requireValue(zPreviewInput.shape.account_ids.toJSONSchema().maxItems),
    requireValue(zConfirmInput.shape.account_ids.toJSONSchema().maxItems),
  ),
  roleChanges: Math.min(
    requireValue(zRoleChanges.shape.changes.toJSONSchema().maxItems),
    requireValue(zConfirmRoleChanges.shape.changes.toJSONSchema().maxItems),
  ),
};
