import type { useSchoolClasses } from "../hooks/useSchoolClasses";

import { DataTable, RecordRow, useContainerMatch, useTranslation, ValueText } from "@bod/core";
import { useRef } from "react";

type Classes = ReturnType<typeof useSchoolClasses>;
type Classroom = Classes["filtered"][number];

// tri sloupce potrebuji misto i pro delsi jmeno tridniho ucitele
const tableWidth = (rem: number) => 36 * rem;

export function ClassDirectory({ model, pending }: { model?: Classes; pending: boolean }) {
  const rows = model?.filtered ?? [];
  const onOpen = (id: string) => model?.setRecord(id);
  const { t } = useTranslation("school");
  const container = useRef<HTMLDivElement>(null);
  const wide = useContainerMatch(container, tableWidth, "viewport");
  const teacher = (item: Classroom, withIcon = false) => (
    <ValueText kind={withIcon ? "person" : undefined} tone={item.teacher ? "neutral" : "warning"}>
      {item.teacher ?? t("classes.noTeacher")}
    </ValueText>
  );
  const title = ({ name, grade }: Classroom) =>
    grade ? t("classes.withGrade", { name, grade }) : name;
  return (
    <div ref={container}>
      {wide ? (
        <DataTable
          label={t("classes.title")}
          pending={pending}
          rows={rows}
          getKey={(item) => item.id}
          selection={{
            value: "",
            label: (item) => t("classes.openNamed", { name: item.name }),
            onChange: onOpen,
          }}
          columns={[
            {
              key: "class",
              label: t("copy.class"),
              render: (item) => (
                <>
                  <strong>{title(item)}</strong>
                  {item.names.length > 0 && <ValueText>{item.names.join(", ")}</ValueText>}
                </>
              ),
            },
            {
              key: "teacher",
              label: t("copy.classTeacher"),
              render: (item) => teacher(item, true),
            },
            {
              key: "students",
              numeric: true,
              label: t("classes.students"),
              render: (item) => item.count,
            },
          ]}
        />
      ) : (
        <ul className="ui-flat-list" aria-label={t("classes.title")} aria-busy={pending}>
          {pending
            ? [0, 1, 2].map((key) => <RecordRow key={key} pending />)
            : rows.map((item) => (
                <RecordRow
                  key={item.id}
                  title={title(item)}
                  open={{ label: t("classes.open"), onClick: () => onOpen(item.id) }}
                  metadata={
                    <>
                      {teacher(item, true)}
                      <ValueText kind="group">
                        {t("classes.studentCount", { count: item.count })}
                      </ValueText>
                    </>
                  }
                >
                  {item.names.length > 0 && <p>{item.names.join(", ")}</p>}
                </RecordRow>
              ))}
        </ul>
      )}
    </div>
  );
}
