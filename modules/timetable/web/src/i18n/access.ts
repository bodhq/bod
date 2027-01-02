import type { MessageShape } from "@bod/core";

export const cs = {
  "access.createdEvent": "Přidání pověření k rozvrhu",
  "access.revokedEvent": "Odvolání pověření k rozvrhu",
  "access.manageOnly":
    "Do plánování i správy pověření se dostanete. K otevření týdenního rozvrhu potřebujete také právo číst rozvrh.",
  "access.hint":
    "Pověření rozšiřuje přehled výuky skupiny. Pro týdenní rozvrh potřebuje příjemce roli s právem číst rozvrh. Ostatní práva zůstávají beze změny.",
  "access.scope":
    "Ověřte, že příjemce má v aktivní roli právo číst rozvrh. Pověření se vztahuje na rozvrh skupiny a šablony. Neotevírá historii, mimořádnou výuku ani úpravy.",
  "access.select": "Vybrat účet",
  "access.replace": "Změnit účet",
  "access.noAccounts": "Žádný aktivní účet neodpovídá hledání.",
  "access.chooseGroup": "Vyberte skupinu",
  "access.noGroups": "Ve vybraném školním roce nejsou výukové skupiny.",
  "access.datesHint":
    "Které dny výuky příjemce uvidí. Podle období se nabídnou skupiny z jednoho školního roku.",
  "access.timeHint": "Kdy může příjemce rozvrh otevřít. Přístup končí v uvedený čas.",
  "access.invalidDates": "Vyberte dny výuky v jednom školním roce skupiny.",
  "access.invalidInterval": "Přístup musí končit v budoucnu a trvat nejvýše 366 dní.",
  "access.inactive": "Účet už není aktivní. Vyberte jiného příjemce.",
  "access.changed": "Pověření se mezitím změnilo. Zkontrolujte aktuální seznam.",
  "access.revokeHint": "Ostatní pověření a práva účtu zůstanou v platnosti.",
  "access.planned": "Čeká na začátek",
  "access.current": "V době platnosti",
  "access.expired": "Platnost skončila",
  "access.revoked": "Odvoláno",
  "access.revokedAt": "Čas odvolání",
  "access.title": "Zpřístupnění rozvrhu",
  "access.create": "Přidat pověření",
  "access.empty": "Žádná pověření k rozvrhu",
  "access.group": "Výuková skupina",
  "access.person": "Příjemce pověření",
  "access.visibleDates": "Období viditelné výuky",
  "access.validity": "Platnost přístupu",
  "access.revoke": "Odvolat pověření",
  "access.directoryUnavailable": "Pro výběr účtu chybí oprávnění k adresáři účtů.",
} as const;

export const en = {
  "access.createdEvent": "Timetable grant created",
  "access.revokedEvent": "Timetable grant revoked",
  "access.manageOnly":
    "Planning and grant management are available. Opening the weekly view also requires timetable read access.",
  "access.hint":
    "A grant extends group visibility. The recipient needs a role with timetable read access to open the weekly view. Other permissions stay the same.",
  "access.scope":
    "Check that the recipient’s active role allows reading the timetable. The grant covers group schedules and templates. It does not grant history, extra lesson or editing access.",
  "access.select": "Select account",
  "access.replace": "Change account",
  "access.noAccounts": "No active accounts match your search.",
  "access.chooseGroup": "Select a group",
  "access.noGroups": "There are no teaching groups for this school year.",
  "access.datesHint":
    "Which lessons the recipient can see. The dates determine which school year supplies the groups.",
  "access.timeHint":
    "When the recipient can view the timetable. Access ends at the specified time.",
  "access.invalidDates": "Select teaching dates within one school year for this group.",
  "access.invalidInterval": "Access must end in the future and last no more than 366 days.",
  "access.inactive": "The account is no longer active. Choose a different recipient.",
  "access.changed": "The grant has changed. Check the latest list.",
  "access.revokeHint": "Other grants and account permissions will remain in effect.",
  "access.planned": "Scheduled",
  "access.current": "In effect",
  "access.expired": "Expired",
  "access.revoked": "Revoked",
  "access.revokedAt": "Revoked at",
  "access.title": "Timetable access",
  "access.create": "Add a grant",
  "access.empty": "No timetable access grants",
  "access.group": "Teaching group",
  "access.person": "Grant recipient",
  "access.visibleDates": "Visible teaching dates",
  "access.validity": "Access validity",
  "access.revoke": "Revoke grant",
  "access.directoryUnavailable": "Selecting a recipient requires account directory access.",
} satisfies MessageShape<typeof cs>;
