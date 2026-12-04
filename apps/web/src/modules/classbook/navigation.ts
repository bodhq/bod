export function classbookViews(can: (permission: string) => boolean, activeRole?: string | null) {
  const personal = ["student", "parent"].includes(activeRole ?? "");
  if (personal) {
    return [
      ...(can("classbook.read") ? [{ id: "overview", title: "Přehled absence" }] : []),
      ...(can("classbook.read") && can("attendance.request")
        ? [{ id: "attendance", title: "Omlouvání absence" }]
        : []),
      ...(can("attendance.request") ? [{ id: "excuses", title: "Moje omluvenky" }] : []),
    ];
  }
  return [
    ...(can("classbook.write") || can("classbook.manage") || can("attendance.mark")
      ? [{ id: "lessons", title: "Deník výuky" }]
      : []),
    ...(can("attendance.excuse") ? [{ id: "decide", title: "Vyřízení omluvenky" }] : []),
    ...(can("classbook.manage") ? [{ id: "manage", title: "Docházka a omluvenky" }] : []),
  ];
}
