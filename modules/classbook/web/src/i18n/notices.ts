import type { MessageShape } from "@bod/core";

export const cs = {
  "notice.accessDenied":
    "Pro toto dítě nebo období nemáte oprávnění k této akci. Ověřte své pověření u školy.",
  "notice.noAbsences": "U uzavřeného oznámení nejsou v tomto přístupu dostupné záznamy absence.",
  "notice.withdrawn": "Oznámení bylo staženo. Další absence se k němu nepřipojí.",
  "notice.label": "Oznámená nepřítomnost",
  "notice.reasonUnavailable": "Důvod není v tomto přístupu dostupný.",
  "notice.retry": "Ověřit odeslání",
  "notice.uncertain":
    "Odpověď na odeslání se ztratila. Ověření zopakuje původní příkaz bez vytvoření druhého oznámení. Údaje zatím nelze měnit.",
  "notice.invalidDate": "Doplňte platné datum a čas začátku i konce.",
  "notice.invalidOrder": "Konec nepřítomnosti musí být po jejím začátku.",
  "notice.past":
    "Oznámení musí začínat v budoucnosti. Již zapsané absence omluvte samostatnou omluvenkou.",
  "notice.tooLong": "Jedno oznámení může zahrnovat nejvýše 366 dní.",
  "notice.selectChild": "Vyberte dítě, jehož nepřítomnost oznamujete.",
  "notice.notAllowed": "K oznámení absence nemáte oprávnění.",
  "notice.overlap":
    "Období se překrývá s již podaným otevřeným oznámením. Zkontrolujte své omluvenky nebo upravte období.",
  "notice.stale": "Oznámení se mezitím změnilo. Načtěte jeho detail znovu před uzavřením.",
  "notice.noRecordedHours": "Skutečné absence se k oznámení připojí po zapsání výuky.",
  "notice.create": "Oznámit budoucí absenci",
  "notice.submit": "Odeslat oznámení",
  "notice.hint":
    "Oznamte nepřítomnost předem. Po zapsání výuky se k oznámení připojí skutečné absence; o jejich omluvení rozhoduje škola.",
  "notice.starts": "Nepřítomnost od",
  "notice.ends": "Nepřítomnost do",
  "notice.period": "Předem oznámené období",
  "notice.close": "Uzavřít oznámení",
  "notice.closeHint":
    "Uzavření ukončí zpracování oznámení a další absence se k němu už nepřipojí. Dosavadní rozhodnutí zůstanou zachovaná.",
  "notice.closeWaiting":
    "Oznámení lze uzavřít až po skončení jeho období a vyřízení navázaných skutečných absencí.",
} as const;

export const en = {
  "notice.accessDenied":
    "You are not authorized for this action for this child or period. Check your authorization with the school.",
  "notice.noAbsences":
    "No absence records are available in this access context for the closed notice.",
  "notice.withdrawn": "The notice was withdrawn. No further absences will be linked to it.",
  "notice.label": "Advance absence notice",
  "notice.reasonUnavailable": "The reason is not available in this access context.",
  "notice.retry": "Verify submission",
  "notice.uncertain":
    "The submission response was lost. Verification retries the original command without creating a second notice. Details cannot be edited until it is verified.",
  "notice.invalidDate": "Enter valid start and end dates and times.",
  "notice.invalidOrder": "The absence must end after it starts.",
  "notice.past":
    "An advance notice must start in the future. Submit an excuse note for an already recorded absence.",
  "notice.tooLong": "A single notice can cover up to 366 days.",
  "notice.selectChild": "Select the child whose absence you are announcing.",
  "notice.notAllowed": "You do not have permission to announce an absence.",
  "notice.overlap":
    "This period overlaps an existing open notice. Check your excuse notes or change the period.",
  "notice.stale": "This notice has changed. Reload its details before closing it.",
  "notice.noRecordedHours": "Recorded absences will be linked after teaching is entered.",
  "notice.create": "Announce a future absence",
  "notice.submit": "Send notice",
  "notice.hint":
    "Announce an absence in advance. Recorded absences will be linked after teaching is entered; the school decides whether to excuse them.",
  "notice.starts": "Absent from",
  "notice.ends": "Absent until",
  "notice.period": "Announced period",
  "notice.close": "Close absence notice",
  "notice.closeHint":
    "Closing finishes the notice workflow and stops further absences from being linked. Existing decisions remain unchanged.",
  "notice.closeWaiting":
    "The notice can be closed after its period ends and all linked recorded absences are resolved.",
} satisfies MessageShape<typeof cs>;
