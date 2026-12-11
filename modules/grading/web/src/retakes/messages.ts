import type { MessageShape } from "@bod/core";
export const retakeCs = {
  retakes: "Opravné hodnocení",
  newRetake: "Naplánovat použití opravy",
  noRetakes: "Žádná oprava hodnocení",
  reviewRetake: "Posoudit dopad opravy",
  retakeApplied: "Oprava použita",
  replace: "Nahradit původní známku",
  include_both: "Započítat obě známky",
  retakeDraftHint:
    "Vyberte již zapsaný koncept opravné známky ze stejné výuky a období. Použití opravy ji zveřejní.",
  retakeGrade: "Opravná známka",
  chooseRetakeGrade: "Vyberte koncept",
  retakeGradeOption: "{{value}}, {{date}}, {{title}}",
  retakeMode: "Započítání do průměru",
  retakeDate: "Datum opravy",
  cancelRetake: "Zrušit návrh opravy",
  applyRetake: "Použít opravu",
  averageBefore: "Průměr před opravou",
  averageAfter: "Průměr po opravě",
  retakeApplyHint:
    "Původní známka zůstane v historii. Změnu započítání a zveřejnění opravné známky provede server společně.",
};
export const retakeEn = {
  retakes: "Retake grades",
  newRetake: "Plan a retake replacement",
  noRetakes: "No retake plans",
  reviewRetake: "Review retake impact",
  retakeApplied: "Retake applied",
  replace: "Replace the original grade",
  include_both: "Include both grades",
  retakeDraftHint:
    "Choose an existing draft retake grade for the same class, subject and period. Applying the plan publishes it.",
  retakeGrade: "Retake grade",
  chooseRetakeGrade: "Select a draft",
  retakeGradeOption: "{{value}}, {{date}}, {{title}}",
  retakeMode: "Average calculation",
  retakeDate: "Retake date",
  cancelRetake: "Cancel retake plan",
  applyRetake: "Apply retake",
  averageBefore: "Average before retake",
  averageAfter: "Average after retake",
  retakeApplyHint:
    "The original grade stays in history. The server updates its contribution and publishes the retake grade together.",
} satisfies MessageShape<typeof retakeCs>;
