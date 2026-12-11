import type { GradeRead } from "@bod/api-client";

import { collectPages, request, useQueryValue } from "@bod/core";
import { useQuery } from "@tanstack/react-query";
export function useGradebook() {
  const [group, setGroup] = useQueryValue("group");
  const [subject, setSubject] = useQueryValue("subject");
  const query = useQuery({
    queryKey: ["grading", "book"],
    queryFn: ({ signal }) =>
      collectPages(
        (offset, limit) =>
          request<GradeRead[]>("GET", "/api/v1/grading/grades", {
            signal,
            query: { offset, limit },
          }),
        signal,
      ),
  });
  return { query, group, setGroup, subject, setSubject };
}
