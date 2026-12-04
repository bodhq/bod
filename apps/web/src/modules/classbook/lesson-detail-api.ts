import { getExcuseDetail, getMyExcuses } from "@/modules/classbook/api";

/** Only the current actor's requests are exposed by this public endpoint. */
export async function getPendingLessonExcuses(
  entryId: string,
  students: string[],
  signal?: AbortSignal,
) {
  const requests = (await getMyExcuses(signal)).filter(
    (request) => request.status === "open" && students.includes(request.student_id),
  );
  const pending: string[] = [];
  for (let offset = 0; offset < requests.length; offset += 4) {
    signal?.throwIfAborted();
    const details = await Promise.all(
      requests.slice(offset, offset + 4).map((request) => getExcuseDetail(request.id, signal)),
    );
    for (const detail of details)
      for (const item of detail.items)
        if (
          detail.status === "open" &&
          item.lesson_id === entryId &&
          item.item.decision === "pending"
        )
          pending.push(item.attendance.id);
  }
  return pending;
}
