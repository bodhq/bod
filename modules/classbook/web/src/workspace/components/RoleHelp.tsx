import { i18n as moduleI18n, Stack, useTranslation as useModuleTranslation } from "@bod/core";

export function RoleHelp({ context, permissions }: { context: string; permissions: string[] }) {
  useModuleTranslation("classbook");
  if (!permissions.includes("attendance.excuse")) return null;
  return (
    <Stack>
      <p>{moduleI18n.t("classbook:copy.excusingYourOwnClassRequiresATeacher")}</p>
      {context !== "teacher" && (
        <p role="status">{moduleI18n.t("classbook:copy.chooseTheTeacherIdentityForAClass")}</p>
      )}
      <p>{moduleI18n.t("classbook:copy.forNormalClassTeacherWorkAlsoAllow")}</p>
    </Stack>
  );
}
