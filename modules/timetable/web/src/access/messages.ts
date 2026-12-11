import type { MessageShape } from "@bod/core";
export const accessCs = {
  "access.title": "Zpřístupnění rozvrhu",
  "access.hint":
    "Pověření zpřístupňuje rozvrh vybrané skupiny. Období viditelné výuky a platnost samotného přístupu se nastavují zvlášť. Neuděluje právo rozvrh měnit.",
  "access.create": "Přidat pověření",
  "access.empty": "Žádná pověření k rozvrhu",
  "access.group": "Výuková skupina",
  "access.person": "Příjemce pověření",
  "access.visibleDates": "Období viditelné výuky",
  "access.validity": "Platnost přístupu",
  "access.starts": "Přístup od",
  "access.ends": "Přístup do",
  "access.revoke": "Odvolat pověření",
  "access.revokeHint": "Příjemce ztratí přístup udělený tímto pověřením.",
  "access.revoked": "Pověření bylo odvoláno.",
  "access.directoryUnavailable": "Pro výběr účtu chybí oprávnění k adresáři účtů.",
};
export const accessEn = {
  "access.title": "Timetable access",
  "access.hint":
    "A grant allows viewing the selected group's timetable. Set the visible teaching dates separately from the grant's validity. It does not allow editing.",
  "access.create": "Add a grant",
  "access.empty": "No timetable access grants",
  "access.group": "Teaching group",
  "access.person": "Grant recipient",
  "access.visibleDates": "Visible teaching dates",
  "access.validity": "Access validity",
  "access.starts": "Access starts",
  "access.ends": "Access ends",
  "access.revoke": "Revoke grant",
  "access.revokeHint": "The recipient will lose the access given by this grant.",
  "access.revoked": "Grant revoked.",
  "access.directoryUnavailable": "Selecting a recipient requires account directory access.",
} satisfies MessageShape<typeof accessCs>;
