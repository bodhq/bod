import { i18n as moduleI18n, useTranslation as useModuleTranslation } from "@bod/core";
export function RoleHelp({ context, permissions }: { context: string; permissions: string[] }) {
  useModuleTranslation("classbook");
  if (!permissions.includes("attendance.excuse")) return null;
  return (
    <div className="ui-stack">
      <p>{moduleI18n.t("classbook:copy.excusingYourOwnClassRequiresATeacher")}</p>
      {context !== "teacher" && (
        <p role="status">{moduleI18n.t("classbook:copy.chooseTheTeacherIdentityForAClass")}</p>
      )}
      <p>{moduleI18n.t("classbook:copy.forNormalClassTeacherWorkAlsoAllow")}</p>
    </div>
  );
}
