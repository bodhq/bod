import { usePagedRows } from "@bod/core";
import { useEffect, useState } from "react";

import { registryQueries } from "../../api";

export function useRegistryAccounts() {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilter(search);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);
  const query = usePagedRows((offset) => registryQueries.accounts(filter, offset), 20);
  return { search, setSearch, query };
}
