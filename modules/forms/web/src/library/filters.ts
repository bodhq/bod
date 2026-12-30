import { i18n } from "@bod/core";

export function formFilters(can: (permission: string) => boolean) {
  const managed = can("forms.write") || can("forms.manage");
  const inbox = can("forms.respond");
  const options = [
    ...(inbox ? [{ value: "inbox", label: i18n.t("forms:library.toAnswer") }] : []),
    { value: "answered", label: i18n.t("forms:library.answered") },
    ...(managed ? [{ value: "managed", label: i18n.t("forms:library.managed") }] : []),
    { value: "all", label: i18n.t("forms:all") },
  ];
  const initial = managed ? "managed" : inbox ? "inbox" : "all";
  return {
    options,
    resolve: (requested: string) =>
      options.some((item) => item.value === requested) ? requested : initial,
  };
}
