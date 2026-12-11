import type { RecipientChoice } from "@bod/api-client";

import {
  ChoicePicker,
  collectPages,
  ErrorState,
  LoadingState,
  request,
  usePermissions,
  useTranslation,
  workspaceKey,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

export function RecipientPicker({
  label,
  value,
  onChange,
  multiple = true,
  excludeIds = [],
}: {
  label: string;
  value: string[];
  onChange: (value: string[]) => void;
  multiple?: boolean;
  excludeIds?: string[];
}) {
  const { t } = useTranslation();
  const can = usePermissions();
  const allowed = can("forms.write") || can("communication.use");
  const people = useQuery({
    queryKey: [...workspaceKey, "recipient-directory"],
    queryFn: ({ signal }) =>
      collectPages(
        (offset, limit) =>
          request<RecipientChoice[]>("GET", "/api/v1/school/recipient-directory", {
            signal,
            query: { offset, limit },
          }),
        signal,
        { pageSize: 100 },
      ),
    enabled: allowed,
  });
  if (!allowed) return <p>{t("records.pickerUnavailable", { label })}</p>;
  if (people.isPending) return <LoadingState layout="inline" />;
  if (people.isError) return <ErrorState error={people.error} onRetry={people.refetch} />;
  return (
    <ChoicePicker
      label={label}
      value={value}
      onChange={onChange}
      multiple={multiple}
      options={people.data
        .filter((person) => person.is_active && !excludeIds.includes(person.id))
        .map((person) => ({ value: person.id, label: person.name }))}
    />
  );
}
