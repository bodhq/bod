import {
  EmptyState,
  ErrorState,
  i18n as moduleI18n,
  Select,
  useTranslation as useModuleTranslation,
} from "@bod/core";
import { UsersRound } from "lucide-react";

import { resolveChild } from "../child-selection";
import { childOptions, type useChildren } from "../hooks/useChildren";

// pro volbu ditete v rodicovskem pohledu, omez na dostupne vazby.
export function ChildPicker({
  value,
  onChange,
  query,
  all = false,
  compact = false,
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  query: ReturnType<typeof useChildren>["children"];
  all?: boolean;
  compact?: boolean;
  disabled?: boolean;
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
  const options = childOptions(query);
  const loading = !options;
  if (!loading && !options.length)
    return (
      <EmptyState title={moduleI18n.t("school:copy.noChildIsLinkedToYourAccount")}>
        {moduleI18n.t("school:copy.aSchoolAdministratorManagesParentStudentLinks")}
      </EmptyState>
    );
  const unavailable = !loading && !!value && !resolveChild(options, value);
  return (
    <Select
      label={compact ? undefined : moduleI18n.t("school:copy.child")}
      aria-label={compact ? moduleI18n.t("school:copy.child") : undefined}
      variant={compact ? "navigation" : "field"}
      icon={compact ? UsersRound : undefined}
      value={loading ? "" : value}
      error={unavailable ? moduleI18n.t("school:copy.childUnavailable") : undefined}
      disabled={disabled || loading}
      onValueChange={(value) => onChange(value)}
    >
      {loading && <option value="">{moduleI18n.t("school:copy.loadingChildren")}</option>}
      {!loading && all && <option value="">{moduleI18n.t("school:copy.allChildren")}</option>}
      {options?.map((child) => (
        <option key={child.student_id} value={child.student_id}>
          {child.name}
        </option>
      ))}
    </Select>
  );
}
