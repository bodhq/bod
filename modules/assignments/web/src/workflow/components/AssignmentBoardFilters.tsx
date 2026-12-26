import type { Ref } from "react";
import type { useAssignmentBoard } from "../hooks/useAssignmentBoard";

import {
  ChoiceGroup,
  Input,
  PanelToolbar,
  Select,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";

// stejny radek pri nacitani i po nem. bez modelu rezervuje misto bez aktivnich ovladacu.
export function AssignmentBoardFilters({
  searchRef,
  model,
}: {
  searchRef?: Ref<HTMLInputElement>;
  model?: ReturnType<typeof useAssignmentBoard>;
}) {
  const { t } = useTranslation("assignments");
  const can = usePermissions();
  const canWrite = can("assignments.write");
  const teacher = canWrite || can("assignments.manage");
  const [search] = useQueryValue("search");
  const [filter] = useQueryValue("filter", "all");
  return (
    <PanelToolbar>
      <Input
        disabled={!model}
        ref={searchRef}
        type="search"
        fieldWidth="standard"
        aria-label={t("findRecord")}
        placeholder={t("findRecord")}
        value={model?.search ?? search}
        onChange={(event) => model?.setSearch(event.target.value, {}, { replace: true })}
      />
      {model && teacher && (model.teachingGroups.length > 1 || model.groupId) && (
        <Select
          fieldWidth="standard"
          aria-label={t("group")}
          searchable
          value={model.groupId}
          onValueChange={model.setGroupId}
        >
          <option value="">{t("board.allGroups")}</option>
          {model.teachingGroups.map(([id, label]) => (
            <option key={id} value={id}>
              {label || t("unknownGroup")}
            </option>
          ))}
        </Select>
      )}
      {model && (model.subjects.length > 1 || model.subject) && (
        <Select
          fieldWidth="standard"
          aria-label={t("subject")}
          value={model.subject}
          onValueChange={model.setSubject}
        >
          <option value="">{t("board.allSubjects")}</option>
          {model.subjects.map(([id, name]) => (
            <option key={id} value={id}>
              {name || t("unknownSubject")}
            </option>
          ))}
        </Select>
      )}
      <ChoiceGroup
        disabled={!model}
        layout="wrap"
        variant="filter"
        stretch={false}
        label={t("filterLabel")}
        value={model?.filter ?? filter}
        onChange={(value) => model?.setFilter(value)}
        options={[
          { value: "all", label: t("all") },
          { value: "upcoming", label: t("upcoming") },
          { value: "past", label: t("past") },
          ...(teacher
            ? [{ value: "drafts", label: t("drafts") }]
            : [
                { value: "todo", label: t("board.todo") },
                { value: "returned", label: t("board.state.returned") },
                { value: "reviewed", label: t("feedback") },
              ]),
        ]}
      />
    </PanelToolbar>
  );
}
