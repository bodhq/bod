import { type BoardLesson, isCancelled, lessonKey, lessonRoom } from "../schedule/board-lesson";

const escapeCalendar = (value: string) =>
  value
    .replaceAll("\\", "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replaceAll(";", "\\;")
    .replaceAll(",", "\\,");

const calendarTime = (value: string) => new Date(value).toISOString().replace(/[-:]|\.\d{3}/g, "");

// skladani radku respektuje 75 oktetu a nedeli vicebajtove znaky UTF-8
function fold(line: string) {
  let result = "",
    current = "",
    size = 0;
  const encoder = new TextEncoder();
  for (const char of line) {
    const length = encoder.encode(char).length;
    if (size + length > 75) {
      result += `${current}\r\n`;
      current = " ";
      size = 1;
    }
    current += char;
    size += length;
  }
  return result + current;
}

export function scheduleCalendar<T extends BoardLesson>(
  lessons: T[],
  description: (lesson: T) => string,
  now = new Date(),
) {
  const seen = new Set<string>();
  const events = lessons.flatMap((lesson) => {
    const id = lessonKey(lesson);
    if (seen.has(id)) return [];
    seen.add(id);
    const cancelled = isCancelled(lesson);
    const room = cancelled ? null : lessonRoom(lesson);
    return [
      "BEGIN:VEVENT",
      `UID:${encodeURIComponent(id)}@bod.local`,
      `DTSTAMP:${calendarTime(now.toISOString())}`,
      `DTSTART:${calendarTime(lesson.starts_at)}`,
      `DTEND:${calendarTime(lesson.ends_at)}`,
      `SUMMARY:${escapeCalendar(lesson.subject_name)}`,
      `DESCRIPTION:${escapeCalendar(description(lesson))}`,
      ...(room ? [`LOCATION:${escapeCalendar(room)}`] : []),
      `STATUS:${cancelled ? "CANCELLED" : "CONFIRMED"}`,
      "END:VEVENT",
    ];
  });
  return `${[
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//bod//Timetable export//EN",
    "CALSCALE:GREGORIAN",
    ...events,
    "END:VCALENDAR",
  ]
    .map(fold)
    .join("\r\n")}\r\n`;
}
