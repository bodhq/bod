import { defineRouteMiddleware } from "@astrojs/starlight/route-data";

import { isTechnical } from "./navigation";

export const onRequest = defineRouteMiddleware(({ locals }) => {
  const route = locals.starlightRoute;
  const technical = isTechnical(route.id);
  const belongsHere = (href: string) => isTechnical(href.replace(/^\/|\/$/g, "")) === technical;

  route.sidebar = route.sidebar.filter((entry) => {
    if (entry.type === "link") return entry.href === "/" || belongsHere(entry.href);
    return entry.entries.some((item) => item.type === "link" && belongsHere(item.href));
  });
  for (const direction of ["prev", "next"] as const) {
    const link = route.pagination[direction];
    if (link && !belongsHere(link.href)) route.pagination[direction] = undefined;
  }
});
