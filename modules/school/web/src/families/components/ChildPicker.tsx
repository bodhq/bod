import type { useChildren } from "../hooks/useChildren";

import {
  EmptyState,
  ErrorState,
  i18n as moduleI18n,
  Select,
  useTranslation as useModuleTranslation,
} from "@bod/core";

export function ChildPicker({
  value,
  onChange,
  query,
  all = false,
}: {
  value: string;
  onChange: (value: string) => void;
  query: ReturnType<typeof useChildren>["children"];
  all?: boolean;
}) {
  useModuleTranslation("school");
  if (query.isError)
    return (
      <ErrorState
        title={moduleI18n.t("school:copy.couldNotLoadChildren")}
        error={query.error}
        onRetry={() => query.refetch()}
      />
    );
  if (!query.isPending && !query.data?.length)
    return (
      <EmptyState title={moduleI18n.t("school:copy.noChildIsLinkedToYourAccount")}>
        {moduleI18n.t("school:copy.aSchoolAdministratorManagesParentStudentLinks")}
      </EmptyState>
    );
  return (
    <Select
      label={moduleI18n.t("school:copy.child")}
      value={value}
      disabled={query.isPending}
      onValueChange={(value) => onChange(value)}
    >
      {query.isPending && <option value="">{moduleI18n.t("school:copy.loadingChildren")}</option>}
      {all && <option value="">{moduleI18n.t("school:copy.allChildren")}</option>}
      {(query.data ?? []).map((child) => (
        <option key={child.student_id} value={child.student_id}>
          {child.name}
        </option>
      ))}
    </Select>
  );
}
