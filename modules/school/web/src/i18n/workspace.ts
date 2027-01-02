import type { MessageShape } from "@bod/core";

export const cs = {
  "scope.year": "Školní rok",
  "scope.loadMore": "Načíst další roky",
  "scope.failed": "Školní roky se nepodařilo načíst",
  "scope.loading": "Načítám školní roky…",
  "navigation.classes": "Třídy",
  "navigation.people": "Lidé",
  "navigation.groupsHint": "Zkontrolujte, kteří žáci z jednotlivých tříd se učí společně.",
  "navigation.groups": "Výukové skupiny",
  "navigation.foundation": "Podklady školy",
  "navigation.groupList": "Skupiny",
  "navigation.divisions": "Dělení tříd",
  "navigation.subjects": "Předměty",
  "navigation.studyFields": "Obory studia",
  "navigation.specializations": "Zaměření",
  "navigation.title": "Škola",
  "navigation.years": "Školní roky",
} as const;

export const en = {
  "scope.year": "School year",
  "scope.loadMore": "Load more years",
  "scope.failed": "Could not load school years",
  "scope.loading": "Loading school years…",
  "navigation.classes": "Classes",
  "navigation.people": "People",
  "navigation.groupsHint": "See which students from each class are taught together.",
  "navigation.groups": "Teaching groups",
  "navigation.foundation": "School foundations",
  "navigation.groupList": "Groups",
  "navigation.divisions": "Class divisions",
  "navigation.subjects": "Subjects",
  "navigation.studyFields": "Study fields",
  "navigation.specializations": "Specializations",
  "navigation.title": "School",
  "navigation.years": "School years",
} satisfies MessageShape<typeof cs>;
