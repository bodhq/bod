import { authPaths } from "@bod/core";

export type ModuleTarget = { id: string; navigation: { href: string } };

// Jediná konvence pro rezervovanou adresu při načítání nebo chybě definice.
export function pendingModulePath(id: string, query = "") {
  return `${authPaths.home}/${encodeURIComponent(id)}${query ? `?${query}` : ""}`;
}

// Cíl pochází z navigace modulu, kontext konkrétního odkazu má přednost.
export function moduleLink(modules: readonly ModuleTarget[], id: string, query = "") {
  const href = modules.find((module) => module.id === id)?.navigation.href;
  if (!href?.startsWith(`${authPaths.home}/`)) return undefined;
  const target = new URL(href, window.location.origin);
  if (target.origin !== window.location.origin || !target.pathname.startsWith(`${authPaths.home}/`))
    return undefined;
  if (!target.search && !target.hash)
    return query ? `${target.pathname}?${query}` : target.pathname;
  for (const [key, value] of new URLSearchParams(query)) target.searchParams.set(key, value);
  return target.pathname + target.search + target.hash;
}
