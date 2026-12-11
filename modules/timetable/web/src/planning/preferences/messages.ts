import type { MessageShape } from "@bod/core";
export const preferenceCs = {
  "priority.studentGapImportance": "Přednost souvislého dne žáků",
  "priority.studentGapHint":
    "Vyšší násobek dává omezení oken žáků větší přednost než přesunům a koncům výuky. Okna učitelů používají základní váhu pravidla.",
  "priority.field.student_weight": "Násobek váhy pro žáky",
  "priority.lateScoring": "Jak hodnotit pozdní konec",
  "priority.lateScoring.days": "Podle počtu pozdních dnů",
  "priority.lateScoring.quarter_hours": "Podle překročení po 15 minutách",
  "priority.dayImportance": "Důležitost dne",
  "priority.dayImportanceHint":
    "1 je běžná důležitost. Vyšší hodnota dává kratšímu dni větší přednost.",
  "priority.dayImportanceSummary": "{{day}}: důležitost {{weight}}",

  "priority.dailyEnds": "Konec výuky podle dne",
  "priority.dailyEndsHint":
    "Bez výjimky platí společný preferovaný konec. Pro jiný čas, například kratší pátek, zapněte výjimku. Jde o přání, nikoli pevný zákaz výuky.",
  "priority.noEndPreference": "Bez časové preference",
  "priority.inheritedEnd": "Společný čas: {{time}}",
  "priority.overrideDay": "Výjimka: {{day}}",
  "priority.visual.overview": "Přehled",
  "priority.visual.description":
    "Povinné podmínky určují přípustný výsledek. Preference zlepšují rozmístění hodin.",
  "priority.visual.search": "Najít pravidlo, učitele nebo výuku",
  "priority.visual.activeCount": "Zapnutá pravidla: {{count}}",
  "priority.visual.minutes": "min",
  "priority.visual.lunchLength": "Souvislá obědová pauza",
  "priority.visual.dailySubjects": "Cílový počet hodin předmětu denně",
  "priority.visual.spacing": "Odstup ve dnech: {{value}}",
  "priority.visual.window": "Časové okno {{start}}–{{end}}",
  "priority.visual.limit": "{{value}}",
  "priority.visual.disabledHint": "Pravidlo se při sestavování nepoužívá.",
  "priority.visual.enabled": "Zapnuto",
  "priority.visual.open": "Zobrazit",
  "priority.visual.noResults": "Žádné pravidlo neodpovídá hledání.",
  "priority.visual.requiredHint":
    "Zapnuté povinné podmínky musí návrh splnit. Není možné je vyvážit lepšími preferencemi.",
  "priority.visual.preferenceHint":
    "Preference jsou cíle, nikoli zákazy. Vyšší váha znamená větší důležitost; všech cílů nemusí jít dosáhnout současně.",
  "priority.visual.fixedHint":
    "Platí vždy. Jejich podklady upravíte u výuky, dostupnosti a učeben.",
  "priority.visual.reviewHint":
    "Chybějící údaje o přesunech a neověřené údaje musí posoudit odpovědná osoba.",
  "priority.visual.fixed.collisions": "Bez kolizí",
  "priority.visual.fixed.coverage": "Úplná výuka",
  "priority.visual.fixed.availability": "Dostupnost a učebny",
  "priority.visual.fixed.transfers": "Reálné přesuny",
  "priority.visual.fixedValue.collisions": "Žádný souběh pro stejného učitele, žáka ani učebnu.",
  "priority.visual.fixedValue.coverage": "Dotace, zamčené hodiny, společné bloky a návaznosti.",
  "priority.visual.fixedValue.availability":
    "Školní kalendář, nedostupnost, kapacity a povinné typy učeben.",
  "priority.visual.fixedValue.transfers": "Známá doba přesunu se musí vejít mezi hodiny.",
  "priority.visual.empty.lunch_break": "Zajistěte souvislý čas na oběd v době otevření jídelny.",
  "priority.visual.empty.minimize_gaps": "Určete přijatelný počet volných hodin mezi výukou.",
  "priority.visual.empty.avoid_late_ends": "Nastavte, do kdy by měla výuka pokud možno končit.",
  "priority.visual.empty.spread_subjects": "Rozložte opakovanou výuku předmětu do více dnů.",
  "priority.visual.empty.teacher_time": "Vyberte učitele a jeho preferované dny a časy výuky.",
  "priority.visual.empty.prefer_near_office": "Vyberte učitele a učebny v blízkosti jeho kabinetu.",
  "priority.visual.empty.minimize_transfers": "Omezte zbytečné přesuny mezi budovami.",
  "priority.visual.empty.prefer_home_room": "Upřednostněte výuku v kmenové učebně třídy.",
  "priority.visual.empty.teaching_time":
    "Vyberte předmět, skupinu nebo úvazek a preferovaný termín.",
  "priority.visual.empty.prefer_room": "Pro konkrétní výuku upřednostněte zvolenou učebnu.",
  "priority.required.transfers": "Známá doba přesunu musí stačit mezi navazujícími hodinami.",
  "priority.needsReview": "Kontroly vyžadující posouzení",
  "priority.needsReviewHint":
    "Chybějící údaje o přesunu, odbornost učitele nebo nepřiřazená běžná učebna nejsou preference. Vyžadují kontrolu odpovědnou osobou; známý nedostatek času na přesun nebo chybějící povinný typ učebny blokuje převzetí.",
  "priority.assignmentPreferences":
    "Preferovaný nejdřívější začátek konkrétní výuky se nastavuje u úvazku. Také jde o preferenci, ne zákaz dřívějšího termínu. Časové preference nenahrazují evidovanou nedostupnost učitele.",

  "priority.addTeacherLunch": "Nastavit oběd učitelů",
  "priority.summary.window": "od {{start}} do {{end}}",
  "priority.summary.distance": "cílová vzdálenost: {{value}}",
  "priority.unbounded": "bez omezení",
  "priority.selectedRoom": "Vybraná učebna",

  "priority.lunchExists": "Oběd pro tento rozsah už existuje. Upravte jeho uložené pravidlo.",
  "priority.category": "Typ pravidel",
  "priority.required": "Povinné podmínky",
  "priority.preferences": "Preference",
  "priority.alwaysRequired": "Základní podmínky sestavení",
  "priority.requiredHint":
    "Tyto podmínky mají přednost před preferencemi. Vycházejí z úvazků, kalendáře, zvonění a dostupných podkladů; jejich hodnoty upravíte v příslušných podkladech.",
  "priority.required.collisions": "Učitel, žák ani učebna nesmějí mít souběžnou výuku.",
  "priority.required.coverage":
    "Dodržet dotace, zamčené hodiny, společné bloky a zadanou délku navazující výuky.",
  "priority.required.availability":
    "Respektovat kalendář, nedostupnost, kapacity a typy učeben. Chybějící údaje musí kontrola označit jako neověřené.",
  "priority.preferencesHint":
    "Cíle pro kvalitu rozvrhu. Vyšší váha zvyšuje jejich důležitost, ale nedělá z nich povinnou podmínku. Nula je vypíná. Všem cílům nemusí jít vyhovět současně.",
  "priority.currentSettings": "Uložené nastavení",
  "priority.defaultSettings": "Výchozí hodnoty",
  "priority.summary.gaps": "cílový počet oken: {{count}}",
  "priority.summary.finish": "preferovaný konec do {{time}}",
  "priority.summary.lunch": "{{duration}} min souvisle mezi {{start}} a {{end}}",
  "priority.summary.spread": "cílový počet hodin denně: {{count}}, odstup ve dnech: {{days}}",
  "priority.lunchAudience": "Komu zajistit oběd",
  "priority.allTeachers": "Všichni učitelé",

  "priority.restoreDefaults": "Obnovit výchozí hodnoty",
  "priority.defaultsDescription":
    "Pravidla platí pro tuto variantu. Závazné podmínky určují, co musí výsledek splnit; preference pomáhají vybrat lepší rozmístění.",
  "priority.installDefaults": "Doplnit výchozí pravidla",
  "priority.missingDefaults":
    "Chybí základní pravidla: {{count}}. Doplnění ponechá vaše vlastní hodnoty i vypnutá pravidla.",
  "priority.defaultsInstalled":
    "Doplněná pravidla: {{count}}. Existující nastavení zůstalo zachované.",
  "priority.targetRequired": "Výchozí hodnoty připravené, vyberte cíl",
  "priority.notConfigured": "Zatím není nastaveno",
  "priority.disableRule": "Vypnout pravidlo",
  "priority.disableRuleHint":
    "Pravidlo zůstane uložené s nulovou vahou. Doplnění výchozího profilu je znovu nezapne.",
  "priority.profileUnavailable": "Výchozí profil není úplný. Načtěte jeho aktuální verzi.",

  "priority.teaching_time": "Časové okno výuky",
  "priority.prefer_room": "Preferovaná učebna",
  "priority.hint.teaching_time":
    "Preferované dny a časy pro úvazek, předmět nebo skupinu. Nejde o tvrdý zákaz jiných termínů.",
  "priority.hint.prefer_room":
    "Preferujte konkrétní učebnu pro úvazek, předmět nebo skupinu, pokud splňuje tvrdá pravidla.",
  "priority.field.teaching_assignment_id": "Úvazek",
  "priority.field.subject_id": "Předmět",
  "priority.field.group_id": "Skupina",
  "priority.field.room_id": "Preferovaná učebna",
  "priority.lunchTimingHint":
    "Celá délka oběda se musí vejít mezi zadané časy. Počítá se i volno během přestávek, ale čas před otevřením jídelny se nezapočítává. Nejde o počet volných vyučovacích hodin.",
  "priority.lunchEarliest": "Nejdřívější možný oběd",
  "priority.lunchInterval": "{{start}} až {{end}}",
  "priority.lunchExampleHint":
    "Ukázka podle dostupnosti oběda. Konkrétní interval závisí na rozmístění výuky a může končit během přestávky.",
  "priority.lunchInvalidWindow": "Časové okno musí být alespoň stejně dlouhé jako obědová pauza.",
  "priority.saveRule": "Uložit pravidlo",
  "priority.lunch_break": "Obědová pauza",
  "priority.hint.lunch_break":
    "Závazná pauza pro třídy včetně podskupin nebo pro učitele. Vlastní pravidlo konkrétní třídy či učitele nahrazuje společné nastavení stejné skupiny.",
  "priority.lunchEnabled": "Vyžadovat obědovou pauzu",
  "priority.lunchScope": "Platí pro",
  "priority.allClasses": "Všechny třídy",
  "priority.lunchRequired": "Závazné pravidlo",
  "priority.field.duration_minutes": "Souvislý čas na oběd (min)",
  "priority.field.window_start": "Oběd je dostupný od",
  "priority.field.window_end": "Oběd musí skončit do",
  "priority.discardTitle": "Zahodit změny preference?",
  "priority.discardDescription": "Změny této preference ještě nejsou uložené.",
  "priority.changed":
    "Preference se mezitím změnila. Zavřete nastavení a zkontrolujte aktuální hodnoty před dalším uložením.",
  "priority.sessionChanged": "Přihlášený účet se změnil. Otevřete nastavení znovu.",
  "priority.title": "Pravidla a preference rozvrhu",
  "priority.description":
    "Preference se ukládají do vybraného návrhu a používají se v diagnostice. Samy hodiny nepřesouvají. Tvrdé kolize mají přednost před vahami preferencí.",
  "priority.loading": "Načítám preference…",
  "priority.configure": "Nastavit",
  "priority.enabled": "Váha: {{weight}}",
  "priority.disabled": "Vypnuto",
  "priority.choose": "Vyberte položku",
  "priority.unavailable": "Dříve uložená položka",
  "priority.weight": "Důležitost",
  "priority.weightHint": "Nula pravidlo vypne. Vyšší váha zvyšuje důležitost při hodnocení.",
  "priority.singleTeacher": "Tento typ preference lze uložit pro jednoho učitele v návrhu.",
  "priority.days": "Preferované dny",
  "priority.invalidWindow": "Začátek musí být dříve než konec časového okna.",
  "priority.save": "Uložit preferenci",
  "priority.referencesFailed": "Podklady pro výběr se nepodařilo načíst.",
  "priority.roomsPermission": "Výběr kabinetu vyžaduje přístup k evidenci učeben.",
  "priority.minimize_gaps": "Méně oken",
  "priority.avoid_late_ends": "Omezit pozdní konce",
  "priority.spread_subjects": "Rozložení předmětů",
  "priority.teacher_time": "Časové preference učitele",
  "priority.prefer_near_office": "Blízkost kabinetu",
  "priority.minimize_transfers": "Méně přesunů",
  "priority.prefer_home_room": "Kmenové učebny",
  "priority.hint.minimize_gaps": "Nastavte, kolik oken je ještě přijatelné a pro koho.",
  "priority.hint.avoid_late_ends": "Preferujte konec výuky před vybraným časem.",
  "priority.hint.spread_subjects":
    "Běžné hodiny rozložte do různých dnů s odstupem. Výchozí limit je jedna hodina předmětu denně; výslovně zadané vícehodinové bloky zůstávají zachované.",
  "priority.hint.teacher_time":
    "Preferované dny a časové okno konkrétního učitele. Nejde o zákaz výuky mimo toto okno.",
  "priority.hint.prefer_near_office":
    "Preferujte učebny blízko vybraného kabinetu. Vzdálenost používá souřadnice plánu budov.",
  "priority.hint.minimize_transfers":
    "Zohledněte přesuny mezi učebnami pro žáky, učitele nebo obě skupiny.",
  "priority.hint.prefer_home_room":
    "Preferujte kmenovou učebnu, pokud výuka nevyžaduje odbornou místnost.",
  "priority.field.max_gaps": "Cílový počet volných hodin za den",
  "priority.field.latest_end": "Nejpozdější preferovaný konec",
  "priority.field.earliest_start": "Nejdřívější preferovaný začátek",
  "priority.field.min_day_distance": "Preferovaný odstup ve dnech",
  "priority.field.max_periods_per_day": "Nejvýše hodin předmětu za den",
  "priority.field.teacher_id": "Vyučující",
  "priority.field.office_room_id": "Kabinet",
  "priority.field.max_distance": "Preferovaná nejvyšší vzdálenost",
  "priority.field.scope": "Pro koho",
  "priority.scope.both": "Žáci i učitelé",
  "priority.scope.teacher": "Učitelé",
  "priority.scope.student": "Žáci",
} as const;
export const preferenceEn = {
  "priority.studentGapImportance": "Prioritize continuous student days",
  "priority.studentGapHint":
    "A higher multiplier prioritizes student gaps over transfers and finishing times. Teacher gaps use the base rule weight.",
  "priority.field.student_weight": "Student weight multiplier",
  "priority.lateScoring": "How to score late finishes",
  "priority.lateScoring.days": "Count late days",
  "priority.lateScoring.quarter_hours": "Count 15-minute overruns",
  "priority.dayImportance": "Day importance",
  "priority.dayImportanceHint":
    "1 is normal importance. Higher values give earlier finishes more priority.",
  "priority.dayImportanceSummary": "{{day}}: importance {{weight}}",

  "priority.dailyEnds": "Finish time by weekday",
  "priority.dailyEndsHint":
    "Days without an override use the shared preferred finish. Enable an override for a different time, such as a shorter Friday. This is a preference, not a ban on teaching.",
  "priority.noEndPreference": "No preferred finish time",
  "priority.inheritedEnd": "Shared time: {{time}}",
  "priority.overrideDay": "Override: {{day}}",
  "priority.visual.overview": "Overview",
  "priority.visual.description":
    "Required conditions define a valid result. Preferences improve lesson placement.",
  "priority.visual.search": "Find a rule, teacher or teaching assignment",
  "priority.visual.activeCount": "Active rules: {{count}}",
  "priority.visual.minutes": "min",
  "priority.visual.lunchLength": "Uninterrupted lunch break",
  "priority.visual.dailySubjects": "Target subject periods per day",
  "priority.visual.spacing": "Day spacing: {{value}}",
  "priority.visual.window": "Time window {{start}}–{{end}}",
  "priority.visual.limit": "{{value}}",
  "priority.visual.disabledHint": "This rule is not used when building the timetable.",
  "priority.visual.enabled": "Enabled",
  "priority.visual.open": "View",
  "priority.visual.noResults": "No rules match your search.",
  "priority.visual.requiredHint":
    "The proposal must meet all enabled required conditions. Better preferences cannot compensate for them.",
  "priority.visual.preferenceHint":
    "Preferences are goals, not prohibitions. Higher weight means higher priority; meeting every goal may be impossible.",
  "priority.visual.fixedHint":
    "Always enforced. Edit their inputs in teaching assignments, availability and rooms.",
  "priority.visual.reviewHint":
    "Missing travel times and unverified data need review by a responsible person.",
  "priority.visual.fixed.collisions": "No collisions",
  "priority.visual.fixed.coverage": "Complete teaching",
  "priority.visual.fixed.availability": "Availability and rooms",
  "priority.visual.fixed.transfers": "Feasible travel",
  "priority.visual.fixedValue.collisions":
    "No overlapping lessons for the same teacher, student or room.",
  "priority.visual.fixedValue.coverage":
    "Required hours, locked lessons, shared blocks and consecutive periods.",
  "priority.visual.fixedValue.availability":
    "School calendar, unavailability, capacities and required room types.",
  "priority.visual.fixedValue.transfers": "Known travel time must fit between lessons.",
  "priority.visual.empty.lunch_break": "Allow uninterrupted lunch during canteen opening hours.",
  "priority.visual.empty.minimize_gaps":
    "Choose an acceptable number of free periods between lessons.",
  "priority.visual.empty.avoid_late_ends": "Choose the preferred time to finish teaching.",
  "priority.visual.empty.spread_subjects": "Spread recurring subject lessons across several days.",
  "priority.visual.empty.teacher_time":
    "Select a teacher and their preferred teaching days and times.",
  "priority.visual.empty.prefer_near_office": "Select a teacher and rooms near their office.",
  "priority.visual.empty.minimize_transfers": "Reduce unnecessary travel between buildings.",
  "priority.visual.empty.prefer_home_room": "Prefer lessons in the class home room.",
  "priority.visual.empty.teaching_time":
    "Select a subject, group or assignment and preferred times.",
  "priority.visual.empty.prefer_room": "Prefer a particular room for selected teaching.",
  "priority.required.transfers": "Recorded transfer times must fit between consecutive lessons.",
  "priority.needsReview": "Checks requiring review",
  "priority.needsReviewHint":
    "Missing transfer data, teacher qualifications or an unassigned ordinary room are not preferences. They require a responsible person to review them; known insufficient transfer time or a missing required room type blocks acceptance.",
  "priority.assignmentPreferences":
    "A preferred earliest start is configured on the teaching assignment. It is also a preference, not a ban on earlier times. Time preferences do not replace recorded teacher unavailability.",

  "priority.addTeacherLunch": "Configure teacher lunch",
  "priority.summary.window": "from {{start}} to {{end}}",
  "priority.summary.distance": "target distance: {{value}}",
  "priority.unbounded": "no limit",
  "priority.selectedRoom": "Selected room",

  "priority.lunchExists": "Lunch is already configured for this scope. Edit the existing rule.",
  "priority.category": "Rule type",
  "priority.required": "Required constraints",
  "priority.preferences": "Preferences",
  "priority.alwaysRequired": "Core generation constraints",
  "priority.requiredHint":
    "These constraints take precedence over preferences. They use workloads, the calendar, bells and available inputs; edit their values in the relevant preparation screens.",
  "priority.required.collisions": "Teachers, students and rooms must not have overlapping lessons.",
  "priority.required.coverage":
    "Respect workloads, locked lessons, synchronized blocks and consecutive lesson lengths.",
  "priority.required.availability":
    "Respect the calendar, unavailability, capacities and room types. Missing data must be marked as unverified.",
  "priority.preferencesHint":
    "Timetable quality targets. A higher weight increases importance without making a target mandatory. Zero disables it. Meeting all targets at once may be impossible.",
  "priority.currentSettings": "Saved settings",
  "priority.defaultSettings": "Default values",
  "priority.summary.gaps": "target free periods: {{count}}",
  "priority.summary.finish": "preferred finish by {{time}}",
  "priority.summary.lunch": "{{duration}} continuous minutes between {{start}} and {{end}}",
  "priority.summary.spread": "target periods per day: {{count}}, at least {{days}} days apart",
  "priority.lunchAudience": "Who needs a lunch break",
  "priority.allTeachers": "All teachers",

  "priority.restoreDefaults": "Restore default values",
  "priority.defaultsDescription":
    "New drafts receive base rules automatically. All weights and parameters are editable; zero disables a rule. Rules for a specific teacher or room require a target.",
  "priority.installDefaults": "Add missing default rules",
  "priority.missingDefaults":
    "Missing base rules: {{count}}. Adding defaults preserves your custom values and disabled rules.",
  "priority.defaultsInstalled": "Rules added: {{count}}. Existing settings have been preserved.",
  "priority.targetRequired": "Defaults ready, select a target",
  "priority.notConfigured": "Not configured yet",
  "priority.disableRule": "Disable rule",
  "priority.disableRuleHint":
    "The rule stays saved with zero weight. Adding missing defaults will not enable it again.",
  "priority.profileUnavailable": "The default profile is incomplete. Reload the current profile.",

  "priority.teaching_time": "Teaching time window",
  "priority.prefer_room": "Preferred room",
  "priority.hint.teaching_time":
    "Preferred days and times for an assignment, subject or group. Other times are not prohibited.",
  "priority.hint.prefer_room":
    "Prefer a specific room for an assignment, subject or group when hard constraints are satisfied.",
  "priority.field.teaching_assignment_id": "Teaching assignment",
  "priority.field.subject_id": "Subject",
  "priority.field.group_id": "Group",
  "priority.field.room_id": "Preferred room",
  "priority.lunchTimingHint":
    "The entire lunch duration must fit within these times. Free time during breaks counts, but time before the canteen opens does not. This is not a count of free lesson periods.",
  "priority.lunchEarliest": "Earliest possible lunch",
  "priority.lunchInterval": "{{start}} to {{end}}",
  "priority.lunchExampleHint":
    "Example based on lunch availability. The actual interval depends on lesson placements and may end during a break.",
  "priority.lunchInvalidWindow": "The time window must be at least as long as the lunch break.",
  "priority.saveRule": "Save rule",
  "priority.lunch_break": "Lunch break",
  "priority.hint.lunch_break":
    "A required break for classes including subgroups, or for teachers. A class or teacher override replaces the shared setting for that audience.",
  "priority.lunchEnabled": "Require a lunch break",
  "priority.lunchScope": "Applies to",
  "priority.allClasses": "All classes",
  "priority.lunchRequired": "Required constraint",
  "priority.field.duration_minutes": "Continuous lunch time (min)",
  "priority.field.window_start": "Lunch is available from",
  "priority.field.window_end": "Lunch must finish by",
  "priority.discardTitle": "Discard preference changes?",
  "priority.discardDescription": "The changes to this preference have not been saved.",
  "priority.changed":
    "The preference changed. Close these settings and review the current values before saving again.",
  "priority.sessionChanged": "The signed-in account changed. Open the settings again.",
  "priority.title": "Timetable rules and preferences",
  "priority.description":
    "Preferences are saved for the selected draft and used in diagnostics. They do not move lessons. Hard constraints take priority over preference weights.",
  "priority.loading": "Loading preferences…",
  "priority.configure": "Configure",
  "priority.enabled": "Weight: {{weight}}",
  "priority.disabled": "Disabled preference",
  "priority.choose": "Choose an option",
  "priority.unavailable": "Previously saved item",
  "priority.weight": "Weight",
  "priority.weightHint":
    "Zero disables the rule. A higher weight increases its importance in evaluation.",
  "priority.singleTeacher": "This preference type supports one teacher per draft.",
  "priority.days": "Preferred days",
  "priority.invalidWindow": "The start must precede the end of the time window.",
  "priority.save": "Save preference",
  "priority.referencesFailed": "Could not load selection data.",
  "priority.roomsPermission": "Selecting an office requires access to room records.",
  "priority.minimize_gaps": "Fewer gaps",
  "priority.avoid_late_ends": "Avoid late finishes",
  "priority.spread_subjects": "Spread subjects",
  "priority.teacher_time": "Teacher time preferences",
  "priority.prefer_near_office": "Near the teacher’s office",
  "priority.minimize_transfers": "Fewer room transfers",
  "priority.prefer_home_room": "Home rooms",
  "priority.hint.minimize_gaps": "Set how many gaps are acceptable and for whom.",
  "priority.hint.avoid_late_ends": "Prefer lessons finishing before the selected time.",
  "priority.hint.spread_subjects":
    "Spread regular lessons across different days. The default limit is one period per subject per day; explicitly required multi-period blocks are preserved.",
  "priority.hint.teacher_time":
    "Preferred days and time window for one teacher. Teaching outside the window is not prohibited.",
  "priority.hint.prefer_near_office":
    "Prefer rooms near the selected office. Distance uses building-plan coordinates.",
  "priority.hint.minimize_transfers": "Consider room transfers for students, teachers, or both.",
  "priority.hint.prefer_home_room":
    "Prefer the home room when teaching does not require a specialist room.",
  "priority.field.max_gaps": "Target free periods per day",
  "priority.field.latest_end": "Latest preferred finish",
  "priority.field.earliest_start": "Earliest preferred start",
  "priority.field.min_day_distance": "Preferred spacing in days",
  "priority.field.max_periods_per_day": "Maximum subject periods per day",
  "priority.field.teacher_id": "Teacher",
  "priority.field.office_room_id": "Office room",
  "priority.field.max_distance": "Preferred maximum distance",
  "priority.field.scope": "Applies to",
  "priority.scope.both": "Students and teachers",
  "priority.scope.teacher": "Teachers",
  "priority.scope.student": "Students",
} satisfies MessageShape<typeof preferenceCs>;
