import { type MessageShape, registerTranslations } from "@bod/core";

const cs = {
  agenda: "Program školy",
  edit: "Upravit",
  empty: "Zatím zde nejsou žádné záznamy",
  draft: "Koncept",
  published: "Zveřejněno",
  withdrawn: "Staženo",
  active: "Aktivní",
  cancelled: "Zrušeno",
  name: "Název",
  starts: "Začátek",
  ends: "Konec",
  group: "Výuková skupina",
  value: "Hodnota",
  newEvent: "Přidat událost",
  location: "Místo konání",
  allDay: "Celý den",
  range: "Zobrazené období",
  eventHint: "Události informují příjemce. Samy nemění rozvrh ani docházku.",
  allDayHint: "Konec celodenní události je první den po události.",
  pageTitle: "Školní kalendář",
  descriptionLabel: "Popis",
};
const en = {
  agenda: "School agenda",
  edit: "Edit",
  empty: "No records yet",
  draft: "Draft",
  published: "Published",
  withdrawn: "Withdrawn",
  active: "Active",
  cancelled: "Cancelled",
  name: "Name",
  starts: "Starts",
  ends: "Ends",
  group: "Teaching group",
  value: "Value",
  newEvent: "Add event",
  location: "Location",
  allDay: "All day",
  range: "Displayed period",
  eventHint: "Events inform recipients. They do not change lessons or attendance.",
  allDayHint: "The end of an all-day event is the first day after the event.",
  pageTitle: "School calendar",
  descriptionLabel: "Description",
} satisfies MessageShape<typeof cs>;
declare module "@bod/core" {
  interface TranslationCatalogs {
    calendar: typeof cs;
  }
}
registerTranslations("calendar", { cs, en });
