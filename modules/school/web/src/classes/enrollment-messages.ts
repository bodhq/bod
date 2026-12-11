import type { MessageShape } from "@bod/core";
export const enrollmentCs = {
  "enrollment.chooseDate": "Vyberte den zařazení.",
  "enrollment.atomicHint":
    "Zařaďte žáky bez třídy. Před uložením zkontrolujete náhled; všechna potvrzená zařazení se uloží společně.",
  "enrollment.selectStep": "Výběr žáků",
  "enrollment.reviewStep": "Kontrola zařazení",
  "enrollment.effectiveOn": "Zařazení od",
  "enrollment.savedAtomic": "Žáci byli zařazeni do třídy: {{count}}.",
  "enrollment.previewHint":
    "Zkontrolujte cílovou třídu a případné konflikty. Při potvrzení server znovu ověří aktuálnost tohoto náhledu.",
  "enrollment.student": "Žák",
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
    "Původní zařazení začíná právě v den přesunu. Použijte změnu zařazení v detailu žáka.",
  "enrollment.conflict.future_enrollment_overlap":
    "Zařazení se překrývá s již evidovaným budoucím zařazením.",
  "enrollment.conflict.membership_requires_resolution":
    "Nejdřív vyřešte členství ve výukových skupinách.",
  "enrollment.conflict.membership_cannot_close": "Navázané členství nelze automaticky ukončit.",
  "enrollment.conflict.study_field_inactive": "Obor studia není aktivní.",
  "enrollment.conflict.specialization_inactive": "Zaměření není aktivní.",
};
export const enrollmentEn = {
  "enrollment.chooseDate": "Choose the enrollment date.",
  "enrollment.atomicHint":
    "Assign students without a class. Review the preview before saving; all confirmed assignments are saved together.",
  "enrollment.selectStep": "Select students",
  "enrollment.reviewStep": "Review assignments",
  "enrollment.effectiveOn": "Enrolled from",
  "enrollment.savedAtomic": "Students enrolled: {{count}}.",
  "enrollment.previewHint":
    "Check the destination class and any conflicts. Confirmation rechecks that this preview is current.",
  "enrollment.student": "Student",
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
    "The existing enrollment starts on the transfer date. Change it in the student detail.",
  "enrollment.conflict.future_enrollment_overlap": "The assignment overlaps a future enrollment.",
  "enrollment.conflict.membership_requires_resolution": "Resolve teaching group memberships first.",
  "enrollment.conflict.membership_cannot_close":
    "The linked membership cannot be closed automatically.",
  "enrollment.conflict.study_field_inactive": "The study field is inactive.",
  "enrollment.conflict.specialization_inactive": "The specialization is inactive.",
} satisfies MessageShape<typeof enrollmentCs>;
