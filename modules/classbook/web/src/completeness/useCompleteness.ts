import type { ClassbookCompleteness } from "@bod/api-client";

import { addDays, request, today } from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { attendancePeriodError } from "../attendance/attendance";

export function useCompleteness() {
  const [scope, setScope] = useState({
    year: "",
    classId: "",
    from: addDays(today(), -29),
    to: today(),
  });
  const [offset, setOffset] = useState(0);
  const rangeError = attendancePeriodError(scope.from, scope.to);
  const tooLong = !rangeError && addDays(scope.to, 1) > addDays(scope.from, 366);
  const valid = !!scope.classId && !rangeError && !tooLong;
  const query = useQuery({
    queryKey: ["classbook", "completeness", scope, offset],
    queryFn: ({ signal }) =>
      request<ClassbookCompleteness>("GET", "/api/v1/classbook/completeness", {
        signal,
        query: {
          class_id: scope.classId,
          date_from: scope.from,
          date_to: addDays(scope.to, 1),
          offset,
          limit: 50,
        },
      }),
    enabled: valid,
  });
  return {
    scope,
    setScope: (next: typeof scope) => {
      setScope(next);
      setOffset(0);
    },
    offset,
    setOffset,
    rangeError,
    tooLong,
    valid,
    query,
  };
}
