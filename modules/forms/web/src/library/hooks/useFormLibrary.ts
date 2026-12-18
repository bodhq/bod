import { searchText, useAuthUser, usePermissions, useQueryValue } from "@bod/core";

import { useForms } from "../api";

export function useFormLibrary() {
  const canWrite = usePermissions()("forms.write");
  const user = useAuthUser();
  const query = useForms();
  const [search, setSearch] = useQueryValue("search");
  const [filter, setFilter] = useQueryValue("filter", canWrite ? "managed" : "inbox");
  const needle = searchText(search);
  const rows = (query.data ?? [])
    .filter(
      (row) =>
        (!needle ||
          searchText(
            `${row.title} ${row.author_name ?? ""} ${row.fields.map((field) => field.label).join(" ")}`,
          ).includes(needle)) &&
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
