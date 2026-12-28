import type { ReactNode } from "react";

import { DetailList, useTranslation } from "@bod/core";

// poradi udaju je stejne v navrhu i ve zverejnenem rozvrhu, odkazy dodava konkretni pohled.
export function LessonFacts({
  group,
  room,
  teacher,
  recordedRoom,
}: {
  group: ReactNode;
  room: ReactNode;
  teacher: ReactNode;
  recordedRoom?: string;
}) {
  const { t } = useTranslation("timetable");
  return (
    <DetailList
      layout="summary"
      items={[
        {
          key: "group",
          kind: "group" as const,
          label: t("detail.group"),
          value: group,
        },
        {
          key: "room",
          kind: "room" as const,
          label: t(recordedRoom ? "detail.scheduledRoom" : "detail.room"),
          value: room,
        },
        ...(recordedRoom
          ? [
              {
                key: "recordedRoom",
                kind: "room" as const,
                label: t("detail.recordedRoom"),
                value: recordedRoom,
              },
            ]
          : []),
        {
          key: "teacher",
          kind: "person" as const,
          label: t("detail.teacher"),
          value: teacher,
        },
      ]}
    />
  );
}
