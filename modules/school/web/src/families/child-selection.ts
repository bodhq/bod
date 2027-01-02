import type { SchoolChildRead } from "@bod/api-client";

export function resolveChild(
  children: readonly SchoolChildRead[],
  requested: string,
  preferred = "",
) {
  // vyslovna volba v odkazu ma prednost i tehdy, kdyz uz dite neni dostupne
  if (requested) return children.find((child) => child.student_id === requested);
  return children.find((child) => child.student_id === preferred) ?? children[0];
}
