import { searchText, useQueryValue } from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { classbookQueries } from "../../workspace/queries";

export function useExcuseInbox() {
  const [search, selectSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [selected, selectRequest] = useQueryValue("request");
  const query = useQuery(classbookQueries.inbox());
  const requests = (query.data ?? []).filter((request) =>
    searchText(`${request.student_name} ${request.reason}`).includes(searchText(search)),
  );
  const pageSize = 10;
  const pageOffset = Math.min(
    offset,
    Math.max(0, Math.floor((requests.length - 1) / pageSize) * pageSize),
  );
  return {
    query,
    search,
    selected,
    requests,
    pageSize,
    pageOffset,
    setOffset,
    page: requests.slice(pageOffset, pageOffset + pageSize),
    setSelected: (id: string | null) => selectRequest(id ?? ""),
    setSearch: (value: string) => {
      selectSearch(value);
      setOffset(0);
    },
  };
}
