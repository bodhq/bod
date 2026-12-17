import type { MessageShape } from "@bod/core";

export const cs = {
  "enrollment.roomCapacity":
    "Po zařazení žáků by ve zveřejněném rozvrhu nestačila kapacita učebny. Zvolte jinou třídu nebo upravte učebnu v rozvrhu.",
  "enrollment.firstConflict": "První dotčený den",
  "enrollment.customPeriod": "Přidat na vlastní období",
  "enrollment.stale": "Podklady se změnily. Obnovte náhled před dalším potvrzením.",
  "enrollment.rejected": "Zařazení se neuložilo",
  "enrollment.reviewTarget":
    "Zkontrolujte cílovou třídu, datum a dotčenou výuku. Po opravě obnovte náhled.",
  "enrollment.editSelection": "Upravit výběr",
  "enrollment.transfer": "Přesunout do jiné třídy",
  "enrollment.transferHint":
    "Vyberte den přesunu a cílovou třídu. Před potvrzením uvidíte změny zařazení a dopady na výukové skupiny.",
  "enrollment.source": "Původní třída",
  "enrollment.destination": "Cílová třída",
  "enrollment.until": "Zařazení do",
  "enrollment.conflicts": "Žáci s konfliktem",
  "enrollment.audiences":
    "Již zveřejněné úkoly, formuláře a události si ponechají své původní příjemce. Přesun je automaticky nepřepíše.",
  "enrollment.resolveGroups": "Členství k vyřešení",
  "enrollment.resolveGroupsHint":
    "Vyberte členství původní třídy, která se mají ukončit. Budoucí členství se odeberou se zachováním záznamu v historii. Skupiny nové třídy zkontrolujte po přesunu.",
  "enrollment.retireEnrollment":
    "Nahradit původní zařazení začínající ve stejný den a zachovat záznam v historii",
  "enrollment.retireMembership": "Odebrat plánované členství: {{name}}",
  "enrollment.closeMembership": "Ukončit členství před dnem přesunu: {{name}}",
  "enrollment.leavingGroups": "Opouštěné skupiny",
  "enrollment.joiningGroups": "Automaticky získané skupiny",
  "enrollment.recheckRequired":
    "Výběr dopadů se změnil. Před potvrzením znovu zkontrolujte náhled.",
  "enrollment.refreshPreview": "Znovu zkontrolovat náhled",
  "enrollment.afterTransfer":
    "Zařazení je uložené. Zkontrolujte členství ve skupinách a návaznou výuku.",
  "enrollment.finish": "Hotovo",
  "enrollment.invalidSelection":
    "Vyberte 1 až 500 žáků, dostupnou cílovou třídu a den uvnitř školního roku.",
  "enrollment.uncertain":
    "Potvrzení se nepodařilo ověřit. Opakování použije stejný příkaz, aby nevzniklo druhé zařazení. Před ověřením výsledek neměňte.",
  "enrollment.chooseDate": "Vyberte den zařazení.",
  "enrollment.atomicHint":
    "Zařaďte žáky bez třídy. Před uložením zkontrolujete náhled; všechna potvrzená zařazení se uloží společně.",
  "enrollment.selectStep": "Výběr žáků",
  "enrollment.reviewStep": "Kontrola zařazení",
  "enrollment.effectiveOn": "Zařazení od",
  "enrollment.savedAtomic": "Žáci byli zařazeni do třídy: {{count}}.",
  "enrollment.previewHint":
    "Zkontrolujte cílovou třídu a případné konflikty. Při potvrzení server znovu ověří aktuálnost tohoto náhledu.",
  "enrollment.fromClass": "Původní třída: {{name}}",
  "enrollment.noClass": "Dosud bez třídy",
  "enrollment.toClass": "Cílová třída: {{name}}",
  "enrollment.blocked": "Nejdřív vyřešte konflikty. Zařazení zatím nelze potvrdit.",
  "enrollment.confirmAtomic": "Potvrdit zařazení",
  "enrollment.reviewAtomic": "Zkontrolovat zařazení",
  "enrollment.conflict.duplicate_student": "Žák je vybrán vícekrát.",
  "enrollment.conflict.student_missing_or_inactive": "Žák chybí nebo jeho účet není aktivní.",
  "enrollment.conflict.student_role_missing": "Účet nemá žákovskou roli.",
  "enrollment.conflict.target_class_invalid": "Cílová třída není dostupná v tomto školním roce.",
  "enrollment.conflict.already_in_target_class": "Žák již patří do cílové třídy.",
  "enrollment.conflict.multiple_current_enrollments": "Žák má více současných zařazení.",
  "enrollment.conflict.current_enrollment_starts_on_date":
    "Původní zařazení začíná v den přesunu. Potvrďte jeho nahrazení níže.",
  "enrollment.conflict.future_enrollment_overlap":
    "Zařazení se překrývá s již evidovaným budoucím zařazením.",
  "enrollment.conflict.membership_requires_resolution":
    "Nejdřív vyřešte členství ve výukových skupinách.",
  "enrollment.conflict.membership_cannot_close": "Navázané členství nelze automaticky ukončit.",
  "enrollment.conflict.study_field_inactive": "Obor studia není aktivní.",
  "enrollment.conflict.specialization_inactive": "Zaměření není aktivní.",
  "enrollment.conflict.linked_validation_failed":
    "Přesun neprošel kontrolou navázané výuky nebo pravidel školy.",
  "enrollment.clear": "Zrušit výběr žáků",
  "enrollment.open": "Rozdělit žáky do tříd",
  "enrollment.title": "Zařazení žáků do tříd",
  "enrollment.hint":
    "Vyberte cílovou třídu a nezařazené žáky. Zařazení platí pro celý vybraný školní rok. Po dokončení můžete pokračovat další třídou. Zápisy se ukládají jednotlivě.",
  "enrollment.invalidTarget": "Vyberte platnou třídu a alespoň jednoho žáka.",
  "enrollment.changed": "Podklady se změnily. Zkontrolujte zařazení žáků a obnovte výběr.",
  "enrollment.sessionChanged": "Přihlášený účet se změnil. Zkontrolujte dosud uložené záznamy.",
  "enrollment.discardTitle": "Zahodit výběr žáků?",
  "enrollment.discardHint": "Uložená zařazení zůstanou zachovaná, neuložený výběr se zahodí.",
  "enrollment.discard": "Zahodit výběr",
  "enrollment.loading": "Načítám třídy a žáky…",
  "enrollment.noClasses": "Nejprve založte třídy pro vybraný školní rok.",
  "enrollment.available": "Nezařazení žáci: {{count}}",
  "enrollment.selected": "Vybráno: {{count}}",
  "enrollment.target": "Cílová třída",
  "enrollment.choose": "Vyberte třídu",
  "enrollment.selectFiltered": "Vybrat všechny výsledky: {{count}}",
  "enrollment.outside": "Vybráno mimo filtr: {{count}}",
  "enrollment.noMatch": "Hledání neodpovídá žádný nezařazený žák.",
  "enrollment.empty": "Všichni dostupní žáci jsou už zařazení.",
  "enrollment.students": "Nezařazení žáci",
  "enrollment.student": "Žák",
  "enrollment.username": "Přihlášení",
  "enrollment.pages": "Stránkování žáků",
  "enrollment.saved": "Uloženo zařazení: {{count}}",
  "enrollment.progress": "Uloženo: {{count}}. Zbývá zpracovat: {{remaining}}.",
  "enrollment.partial": "Část zařazení už byla uložena",
  "enrollment.failed": "Zařazení se nepodařilo dokončit",
  "enrollment.close": "Zavřít",
  "enrollment.assign": "Zařadit žáky: {{count}}",
} as const;

export const en = {
  "enrollment.roomCapacity":
    "A scheduled room would be too small after enrollment. Choose another class or change the room in the timetable.",
  "enrollment.firstConflict": "First affected date",
  "enrollment.customPeriod": "Add for a custom period",
  "enrollment.stale": "The inputs have changed. Refresh the preview before confirming again.",
  "enrollment.rejected": "Enrollment was not saved",
  "enrollment.reviewTarget":
    "Check the destination class, date and affected lessons. Refresh the preview after making corrections.",
  "enrollment.editSelection": "Edit selection",
  "enrollment.transfer": "Transfer to another class",
  "enrollment.transferHint":
    "Choose the transfer date and destination class. Review enrollment and teaching group changes before confirming.",
  "enrollment.source": "Previous class",
  "enrollment.destination": "Destination class",
  "enrollment.until": "Enrolled through",
  "enrollment.conflicts": "Students with conflicts",
  "enrollment.audiences":
    "Already published assignments, forms and events keep their original recipients. This transfer does not automatically update them.",
  "enrollment.resolveGroups": "Memberships to resolve",
  "enrollment.resolveGroupsHint":
    "Select memberships of the original class to end. Future memberships are removed with a record kept in history. Review the new class groups after the transfer.",
  "enrollment.retireEnrollment":
    "Replace the original enrollment starting on the same day and keep a record in history",
  "enrollment.retireMembership": "Remove planned membership: {{name}}",
  "enrollment.closeMembership": "End membership before the transfer date: {{name}}",
  "enrollment.leavingGroups": "Groups being left",
  "enrollment.joiningGroups": "Groups joined automatically",
  "enrollment.recheckRequired":
    "Impact selections have changed. Refresh the preview before confirming.",
  "enrollment.refreshPreview": "Refresh preview",
  "enrollment.afterTransfer": "Enrollment is saved. Review group memberships and related teaching.",
  "enrollment.finish": "Done",
  "enrollment.invalidSelection":
    "Select 1 to 500 students, an available destination class and a date within the school year.",
  "enrollment.uncertain":
    "Confirmation could not be verified. Retrying uses the same command to avoid a second enrollment. Do not change the transfer before verifying its result.",
  "enrollment.chooseDate": "Choose the enrollment date.",
  "enrollment.atomicHint":
    "Assign students without a class. Review the preview before saving; all confirmed assignments are saved together.",
  "enrollment.selectStep": "Select students",
  "enrollment.reviewStep": "Review assignments",
  "enrollment.effectiveOn": "Enrolled from",
  "enrollment.savedAtomic": "Students enrolled: {{count}}.",
  "enrollment.previewHint":
    "Check the destination class and any conflicts. Confirmation rechecks that this preview is current.",
  "enrollment.fromClass": "Previous class: {{name}}",
  "enrollment.noClass": "No class yet",
  "enrollment.toClass": "Destination class: {{name}}",
  "enrollment.blocked": "Resolve conflicts before confirming the assignments.",
  "enrollment.confirmAtomic": "Confirm assignments",
  "enrollment.reviewAtomic": "Review assignments",
  "enrollment.conflict.duplicate_student": "The student is selected more than once.",
  "enrollment.conflict.student_missing_or_inactive": "The student is missing or inactive.",
  "enrollment.conflict.student_role_missing": "The account does not have a student role.",
  "enrollment.conflict.target_class_invalid":
    "The destination class is unavailable in this school year.",
  "enrollment.conflict.already_in_target_class": "The student already belongs to this class.",
  "enrollment.conflict.multiple_current_enrollments":
    "The student has multiple current enrollments.",
  "enrollment.conflict.current_enrollment_starts_on_date":
    "The existing enrollment starts on the transfer date. Confirm its replacement below.",
  "enrollment.conflict.future_enrollment_overlap": "The assignment overlaps a future enrollment.",
  "enrollment.conflict.membership_requires_resolution": "Resolve teaching group memberships first.",
  "enrollment.conflict.membership_cannot_close":
    "The linked membership cannot be closed automatically.",
  "enrollment.conflict.study_field_inactive": "The study field is inactive.",
  "enrollment.conflict.specialization_inactive": "The specialization is inactive.",
  "enrollment.conflict.linked_validation_failed":
    "The transfer failed linked teaching or school rule validation.",
  "enrollment.clear": "Clear student selection",
  "enrollment.open": "Assign students to classes",
  "enrollment.title": "Class enrollment",
  "enrollment.hint":
    "Choose a target class and unassigned students. Enrollment covers the selected school year. Continue with another class after saving. Records are saved individually.",
  "enrollment.invalidTarget": "Choose a valid class and at least one student.",
  "enrollment.changed": "The data changed. Check student enrollments and review your selection.",
  "enrollment.sessionChanged": "The signed-in account changed. Check records already saved.",
  "enrollment.discardTitle": "Discard student selection?",
  "enrollment.discardHint": "Saved enrollments remain; the unsaved selection will be discarded.",
  "enrollment.discard": "Discard selection",
  "enrollment.loading": "Loading classes and students…",
  "enrollment.noClasses": "Create classes for the selected school year first.",
  "enrollment.available": "Unassigned students: {{count}}",
  "enrollment.selected": "Selected: {{count}}",
  "enrollment.target": "Target class",
  "enrollment.choose": "Choose a class",
  "enrollment.selectFiltered": "Select all results: {{count}}",
  "enrollment.outside": "Selected outside filter: {{count}}",
  "enrollment.noMatch": "No unassigned students match your search.",
  "enrollment.empty": "All available students are already enrolled.",
  "enrollment.students": "Unassigned students",
  "enrollment.student": "Student",
  "enrollment.username": "Username",
  "enrollment.pages": "Student pagination",
  "enrollment.saved": "Enrollments saved: {{count}}",
  "enrollment.progress": "Saved: {{count}}. Remaining: {{remaining}}.",
  "enrollment.partial": "Some enrollments were saved",
  "enrollment.failed": "Enrollment could not be completed",
  "enrollment.close": "Close",
  "enrollment.assign": "Enroll students: {{count}}",
} satisfies MessageShape<typeof cs>;
