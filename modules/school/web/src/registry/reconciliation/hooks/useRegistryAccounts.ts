import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { registryQueries } from "../../api";
export function useRegistryAccounts() {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilter(search);
      setOffset(0);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);
  const query = useQuery(registryQueries.accounts(filter, offset));
  return { search, setSearch, offset, setOffset, query };
}
