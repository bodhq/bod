export const community = "https://discord.gg/EVzeUAKp7c";

export const guides = [
  {
    label: "Žáci a rodiče",
    items: [
      { label: "Přihlásit se a obnovit heslo", slug: "guides/account" },
      { label: "Najít hodinu v rozvrhu", slug: "guides/timetable" },
      { label: "Omluvit absenci", slug: "guides/attendance" },
    ],
  },
  {
    label: "Učitelé",
    items: [
      { label: "Zapsat hodinu a docházku", slug: "guides/journal" },
      { label: "Vyřídit omluvenku", slug: "guides/excuses" },
      { label: "Najít volnou učebnu", slug: "guides/rooms" },
    ],
  },
  {
    label: "Rozvrháři",
    items: [
      { label: "Sestavit první rozvrh", slug: "guides/planning" },
      { label: "Přesunout hodinu", slug: "guides/move" },
      { label: "Vyřešit suplování", slug: "guides/changes" },
    ],
  },
];

export const schoolLinks = [
  { label: "Nastavit školu", slug: "getting-started/school-setup" },
  { label: "Co škola může používat", slug: "getting-started/introduction" },
];

export const technicalGuides = [
  {
    label: "Pro správce serveru",
    items: [
      { label: "Provoz a zálohy", slug: "operations/deployment" },
      { label: "Agendy a závislosti", slug: "getting-started/modules" },
    ],
  },
  {
    label: "Pro vývojáře",
    items: [
      { label: "Lokální prostředí", slug: "development/setup" },
      { label: "Architektura", slug: "development/architecture" },
      { label: "První vlastní agenda", slug: "development/modules" },
      {
        label: "Analytické jádro rozvrhu",
        slug: "development/timetable-engine",
      },
      { label: "Mapa kódu", slug: "development/code-map" },
      { label: "HTTP API", slug: "development/api" },
      { label: "Testování", slug: "development/testing" },
      { label: "CI a vydávání", slug: "development/releases" },
      { label: "Sdílené rozhraní", slug: "development/design-system" },
      { label: "Jak psát dokumentaci", slug: "development/documentation" },
    ],
  },
  {
    label: "Vývojová verze",
    collapsed: true,
    items: [
      { label: "Evidence školy", slug: "preview/school" },
      { label: "Výuka a třídnice", slug: "preview/teaching" },
    ],
  },
];

export function isTechnical(slug: string) {
  return (
    slug.startsWith("development/") ||
    slug.startsWith("operations/") ||
    slug.startsWith("preview/") ||
    slug === "getting-started/modules"
  );
}
