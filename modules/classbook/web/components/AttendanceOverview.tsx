import type { AttendanceGrouping, AttendanceOverviewGroup } from "../attendance-overview";

import {
  BadgeGroup,
  type ContentValue,
  DateBadge,
  DisclosureSummary,
  Skeleton,
  useTranslation,
} from "@bod/core";

export function AttendanceOverview({
  value,
  grouping = "subjects",
}: {
  value: ContentValue<readonly AttendanceOverviewGroup[]>;
  grouping?: AttendanceGrouping;
}) {
  const { t, i18n } = useTranslation("classbook");
  const number = new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 1 });
  const groups = value.status === "ready" ? value.data : [null, null, null];
  return (
    <div className="attendance-overview">
      <table className="ui-table attendance-overview-table">
        <caption className="sr-only">
          {t(grouping === "subjects" ? "overview.captionSubjects" : "overview.captionDays")}
        </caption>
        <thead>
          <tr>
            <th scope="col">{t(grouping === "subjects" ? "overview.subject" : "overview.day")}</th>
            <th scope="col">{t("overview.absence")}</th>
            <th scope="col">{t("overview.absent")}</th>
            <th scope="col">{t("overview.total")}</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((group, index) => (
            <tr key={group?.id ?? `loading:${index}`}>
              <th scope="row" className="attendance-overview-subject">
                <span className="attendance-overview-name">
                  {group ? (
                    grouping === "days" ? (
                      group.date ? (
                        new Date(`${group.date}T12:00:00Z`).toLocaleDateString(
                          i18n.resolvedLanguage,
                          { timeZone: "Europe/Prague", weekday: "long" },
                        )
                      ) : (
                        t("overview.unknownDay")
                      )
                    ) : (
                      group.label
                    )
                  ) : (
                    <Skeleton />
                  )}
                </span>
                {grouping === "days" && (!group || group.date) && (
                  <BadgeGroup>
                    {group?.date ? (
                      <DateBadge value={group.date} label={t("overview.lessonDay")} />
                    ) : (
                      <Skeleton variant="badge" />
                    )}
                  </BadgeGroup>
                )}
                <details className="attendance-overview-details">
                  <DisclosureSummary tabIndex={0}>{t("overview.details")}</DisclosureSummary>
                  <dl className="attendance-overview-breakdown">
                    <div>
                      <dt>{t("overview.present")}</dt>
                      <dd>{group ? group.summary.present : <Skeleton />}</dd>
                    </div>
                    <div>
                      <dt>{t("overview.late")}</dt>
                      <dd>{group ? group.summary.late : <Skeleton />}</dd>
                    </div>
                    <div>
                      <dt>{t("overview.early")}</dt>
                      <dd>{group ? group.summary.early : <Skeleton />}</dd>
                    </div>
                    <div>
                      <dt>{t("overview.excused")}</dt>
                      <dd>{group ? group.summary.excused : <Skeleton />}</dd>
                    </div>
                    <div>
                      <dt>{t("attendance.unexcused")}</dt>
                      <dd>{group ? group.summary.unexcused : <Skeleton />}</dd>
                    </div>
                    <div>
                      <dt>{t("overview.unresolved")}</dt>
                      <dd>
                        {group ? group.summary.unresolved + group.summary.pending : <Skeleton />}
                      </dd>
                    </div>
                  </dl>
                </details>
                {group && group.summary.unknown > 0 && (
                  <p className="attendance-hint">
                    {t("overview.missingData", { count: group.summary.unknown })}
                  </p>
                )}
              </th>
              <td className="attendance-overview-value">
                <span className="attendance-overview-mobile-label">{t("overview.absence")}</span>
                <strong>
                  {!group ? (
                    <Skeleton />
                  ) : group.summary.percent == null ? (
                    "—"
                  ) : (
                    `${number.format(group.summary.percent)} %`
                  )}
                </strong>
                <span className="attendance-hint">
                  {!group ? (
                    <Skeleton />
                  ) : group.summary.unknown ? (
                    t("overview.incomplete")
                  ) : (
                    t("overview.minutes", { value: number.format(group.summary.missedMinutes) })
                  )}
                </span>
              </td>
              <td className="attendance-overview-value">
                <span className="attendance-overview-mobile-label">{t("overview.absent")}</span>
                <strong>{group ? group.summary.absent : <Skeleton />}</strong>
              </td>
              <td className="attendance-overview-value">
                <span className="attendance-overview-mobile-label">{t("overview.total")}</span>
                <strong>{group ? group.summary.total : <Skeleton />}</strong>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
