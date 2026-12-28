import {
  Stack,
  SubNavigation,
  usePermissions,
  useRecordCatalog,
  useSearchParams,
  useTranslation,
} from "@bod/core";
import { SchoolYearScope } from "@bod/school";
import { Archive, ClipboardList, FileCheck, UserRoundCheck } from "lucide-react";

import { AttendanceRecords } from "../../attendance/components/AttendanceRecords";
import { DelegationsView } from "../../delegations/views/DelegationsView";
import { ExcuseRecords } from "../../excuses/components/ExcuseRecords";
import { SnapshotsView } from "../../snapshots/views/SnapshotsView";

export function ClassbookManagement() {
  const { t } = useTranslation("classbook");
  const params = useSearchParams();
  const can = usePermissions();
  const { getResource } = useRecordCatalog();
  const items = [
    { id: "attendance_records", title: t("administration.attendance"), icon: ClipboardList },
    { id: "absence_excuse_requests", title: t("administration.excuses"), icon: FileCheck },
    { id: "delegations", title: t("delegations.title"), icon: UserRoundCheck },
    { id: "snapshots", title: t("snapshots.title"), icon: Archive },
  ];
  const selected =
    items.find((item) => item.id === params.get("evidence"))?.id ?? "attendance_records";
  return (
    <Stack>
      <SubNavigation
        showTitle={false}
        label={t("administration.title")}
        items={items.map((item) => {
          const query = new URLSearchParams(params);
          query.set("evidence", item.id);
          query.delete("record");
          query.delete("section");
          query.delete("request");
          return {
            title: item.title,
            icon: item.icon,
            href: `/app/classbook?${query}`,
            isActive: () => selected === item.id,
          };
        })}
      />
      {selected === "delegations" ? (
        <DelegationsView />
      ) : selected === "snapshots" && !can("school.manage") ? (
        <SnapshotsView />
      ) : (
        <SchoolYearScope>
          {(selector) => (
            <Stack>
              {selector}
              {selected === "snapshots" ? (
                <SnapshotsView />
              ) : selected === "absence_excuse_requests" ? (
                <ExcuseRecords resource={getResource("absence_excuse_requests")} />
              ) : (
                <AttendanceRecords resource={getResource("attendance_records")} />
              )}
            </Stack>
          )}
        </SchoolYearScope>
      )}
    </Stack>
  );
}
