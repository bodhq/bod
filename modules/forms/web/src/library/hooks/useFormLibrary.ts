import { textMatcher, useAuthUser, usePermissions, useQueryValue } from "@bod/core";

import { useForms } from "../api";
import { formFilters } from "../filters";

export function useFormLibrary() {
  const can = usePermissions();
  const canWrite = can("forms.write");
  const user = useAuthUser();
  const query = useForms();
  const [search, setSearch] = useQueryValue("search");
  const [requested, setFilter] = useQueryValue("filter");
  const filter = formFilters(can).resolve(requested);
  const matchesText = textMatcher(search);
  const rows = (query.data ?? [])
    .filter(
      (row) =>
        (!search ||
          matchesText(row.title, row.author_name, ...row.fields.map((field) => field.label))) &&
        (filter === "inbox"
          ? row.can_respond && !row.has_responded
          : filter === "answered"
            ? row.has_responded
            : filter === "managed"
              ? row.can_manage || row.author_id === user?.id
              : true),
    )
    .sort((a, b) => {
      const byDue = Date.parse(a.due_at) - Date.parse(b.due_at);
      if (filter === "answered") return -byDue;
      if (filter === "inbox") return byDue;
      const priority = (row: typeof a) =>
        row.can_respond && !row.has_responded
          ? 0
          : row.status === "draft"
            ? 1
            : row.status === "published"
              ? 2
              : 3;
      return priority(a) - priority(b) || (priority(a) === 3 ? -byDue : byDue);
    });
  return { canWrite, query, search, setSearch, filter, setFilter, rows };
}
