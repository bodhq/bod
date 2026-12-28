import { DataTable } from "@bod/core";
import { useState } from "react";

import "../src/i18n";
import { TeachingLoadFilters } from "../src/preparation/teaching-loads/components/TeachingLoadFilters";
import { TeachingLoadValue } from "../src/preparation/teaching-loads/components/TeachingLoadValue";
import { useTeachingLoadDrafts } from "../src/preparation/teaching-loads/hooks/useTeachingLoadDrafts";

export default function TeachingLoadsExample() {
  const [search, setSearch] = useState("");
  const [teacher, setTeacher] = useState("");
  const [group, setGroup] = useState("");
  const [incompleteOnly, setIncompleteOnly] = useState(false);
  const [review, setReview] = useState(false);
  const drafts = useTeachingLoadDrafts("sample");
  const groupName = "1.A";
  const teacherName = "Test";
  const common = {
    assignment: { id: "subject" },
    label: teacherName,
    showWeek: true,
    drafts,
    review: () => setReview(true),
  };
  return (
    <div className="ui-stack">
      <TeachingLoadFilters
        model={{
          search,
          setSearch,
          teacher,
          setTeacher,
          group,
          setGroup,
          incompleteOnly,
          setIncompleteOnly,
          matchingCount: 67,
          missing: 12,
          groupOptions: [{ id: "a", label: groupName, category: undefined }],
          teacherTotals: [{ id: "t", label: teacherName, value: 2 }],
          filtered: !!(search || teacher || group || incompleteOnly),
          clearFilters: () => {
            setSearch("");
            setGroup("");
            setTeacher("");
            setIncompleteOnly(false);
          },
        }}
      />
      <div className="load-matrix ui-uniform-rows">
        <DataTable
          compact
          label={teacherName}
          rows={[
            { id: "a", periods: 3 },
            { id: "b", periods: 0 },
            { id: "c", periods: undefined },
          ]}
          getKey={(row) => row.id}
          columns={[
            {
              key: "subject",
              label: teacherName,
              render: (row) => (row.id === "b" ? teacherName.repeat(18) : teacherName),
            },
            { key: "group", label: groupName, render: () => groupName },
            { key: "teacher", label: teacherName, render: () => teacherName },
            {
              key: "hours",
              label: teacherName,
              numeric: true,
              render: (row) => (
                <TeachingLoadValue
                  {...common}
                  week={{ id: row.id, code: row.id }}
                  readOnly
                  current={row.periods === undefined ? undefined : { periods: row.periods }}
                />
              ),
            },
          ]}
        />
      </div>
      <TeachingLoadValue
        {...common}
        week={{ id: "d", code: "D" }}
        readOnly={false}
        current={{ periods: 2 }}
      />
      <output>{review ? "review" : drafts.count}</output>
    </div>
  );
}
