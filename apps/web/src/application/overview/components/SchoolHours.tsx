import type { DayLesson } from "./DaySchedule";

import { localInstant, timeLabel } from "@bod/core";

function angle(value: string) {
  const local = localInstant(value);
  return Number(local.slice(11, 13)) * 30 + Number(local.slice(14, 16)) / 2;
}

export function SchoolHours({ lessons }: { lessons: readonly DayLesson[] }) {
  // soubezne skupiny mohou koncit v ruznou dobu
  let first = lessons[0]?.starts;
  let last = lessons[0]?.ends;
  if (!first || !last) return <SchoolDial />;
  for (const lesson of lessons) {
    if (Date.parse(lesson.starts) < Date.parse(first)) first = lesson.starts;
    if (Date.parse(lesson.ends) > Date.parse(last)) last = lesson.ends;
  }
  const start = angle(first);
  const duration = Math.max(0, Math.min(360, angle(last) - start));
  return (
    <span className="overview-hours">
      <SchoolDial start={start} duration={duration} />
      <span className="overview-hours-range">
        <time dateTime={first}>{timeLabel(first)}</time>
        <span className="overview-hours-end">
          <span>–</span>
          <time dateTime={last}>{timeLabel(last)}</time>
        </span>
      </span>
    </span>
  );
}

function SchoolDial({ start, duration = 0 }: { start?: number; duration?: number }) {
  return (
    <svg viewBox="0 0 48 48" className="overview-dial" aria-hidden="true">
      <circle cx="24" cy="24" r="24" fill="var(--surface-instrument)" />
      <circle cx="24" cy="24" r="21.5" fill="none" stroke="currentColor" strokeOpacity=".2" />
      <circle
        cx="24"
        cy="24"
        r="17"
        pathLength="60"
        fill="none"
        stroke="currentColor"
        strokeOpacity=".58"
        strokeWidth="1.5"
        strokeDasharray=".35 .65"
      />
      <circle
        cx="24"
        cy="24"
        r="17"
        pathLength="12"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeDasharray=".15 .85"
      />
      {start == null ? (
        <path d="M17 24H31" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
      ) : (
        <>
          <circle
            cx="24"
            cy="24"
            r="21.5"
            pathLength="360"
            fill="none"
            stroke="var(--color-primary)"
            strokeWidth="1.65"
            strokeLinecap="round"
            strokeDasharray="360"
            style={{ rotate: `${start - 90}deg`, strokeDashoffset: 360 - duration }}
          />
          <g stroke="currentColor" strokeLinecap="round">
            <path d="M24 24V14" strokeWidth="2.25" style={{ rotate: `${start}deg` }} />
            <path d="M24 24V10" strokeWidth="1.5" style={{ rotate: `${(start * 12) % 360}deg` }} />
          </g>
          <circle cx="24" cy="24" r="1.5" fill="var(--color-primary)" />
        </>
      )}
    </svg>
  );
}
