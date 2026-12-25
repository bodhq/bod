import { ChoicePicker, ErrorState, LoadingState, SelectionPicker, useTranslation } from "@bod/core";

import { useRecipientDirectory } from "../hooks/useRecipientDirectory";
import { useRosterGroups } from "../hooks/useRosterGroups";

export function RecipientPicker({
  purpose,
  label,
  value,
  onChange,
  multiple = true,
  limit,
  excludeIds = [],
}: {
  label: string;
  value: string[];
  onChange: (value: string[]) => void;
  limit?: number;
  excludeIds?: string[];
} & ({ purpose: "forms"; multiple?: boolean } | { purpose: "communication"; multiple: false })) {
  const { t } = useTranslation();
  const people = useRecipientDirectory(purpose);
  if (!people.allowed) return <p>{t("records.pickerUnavailable", { label })}</p>;
  if (people.isPending) return <LoadingState layout="inline" />;
  if (people.isError) return <ErrorState error={people.error} onRetry={people.refetch} />;
  const excluded = new Set(excludeIds);
  const options = people.data
    .filter((person) => person.is_active && !excluded.has(person.id))
    .map((person) => ({ value: person.id, label: person.name }));
  if (!multiple) return <ChoicePicker {...{ label, value, onChange, options }} />;
  return <FormRecipients {...{ label, value, onChange, options, limit }} />;
}

function FormRecipients({
  label,
  value,
  onChange,
  options,
  limit,
}: {
  label: string;
  value: string[];
  onChange: (selection: string[]) => void;
  options: { value: string; label: string }[];
  limit?: number;
}) {
  const { t: school } = useTranslation("school");
  const groups = useRosterGroups();
  const available = new Set(options.map((row) => row.value));
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const option of options) {
    if (seen.has(option.label)) repeated.add(option.label);
    seen.add(option.label);
  }
  const hints = new Map<string, string>();
  for (const group of groups) {
    for (const id of group.members) {
      if (!hints.has(id) || group.kind === "class") hints.set(id, group.name);
    }
  }
  return (
    <SelectionPicker
      limit={limit}
      {...{ label, value, onChange }}
      options={options.map((option) => {
        const hint = repeated.has(option.label) && hints.get(option.value);
        return hint
          ? {
              ...option,
              label: school("selection.personWithGroup", { name: option.label, group: hint }),
            }
          : option;
      })}
      groups={groups.flatMap((group) => {
        let count = 0;
        for (const id of group.members) if (available.has(id)) count++;
        return count
          ? [
              {
                id: group.id,
                label: school(
                  group.kind === "class" ? "selection.rosterClass" : "selection.rosterGroup",
                  { name: group.name, count },
                ),
                category: school(group.kind === "class" ? "copy.classes" : "copy.teachingGroups"),
                members: group.members,
              },
            ]
          : [];
      })}
    />
  );
}
