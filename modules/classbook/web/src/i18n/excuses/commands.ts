import type { MessageShape } from "@bod/core";

export const cs = {
  "excuseCommand.closeTitle": "Zavřít bez ověření výsledku?",
  "excuseCommand.closeDescription":
    "Zápis už mohl být uložen. Zavření jej nevrátí zpět. Před další úpravou ověřte aktuální stav.",
  "excuseCommand.originalHours": "Ověřované hodiny: {{count}}",
  "excuseCommand.verify": "Ověřit výsledek",
  "excuseCommand.uncertainSubmission":
    "Odpověď na podání omluvenky se ztratila. Ověření zopakuje původní příkaz bez druhého podání. Výběr hodin a důvod zatím nelze měnit.",
  "excuseCommand.uncertainDecision":
    "Odpověď na rozhodnutí se ztratila. Ověření zopakuje stejný příkaz pro původní hodiny i vyjádření. Rozhodnutí zatím nelze měnit.",
} as const;

export const en = {
  "excuseCommand.closeTitle": "Close without verifying the result?",
  "excuseCommand.closeDescription":
    "The change may already be saved. Closing does not undo it. Verify the current state before making another change.",
  "excuseCommand.originalHours": "Lessons being verified: {{count}}",
  "excuseCommand.verify": "Verify result",
  "excuseCommand.uncertainSubmission":
    "The submission response was lost. Verification retries the original command without submitting a second note. The selected lessons and reason cannot be edited until it is verified.",
  "excuseCommand.uncertainDecision":
    "The decision response was lost. Verification retries the same command for the original lessons and note. The decision cannot be edited until it is verified.",
} satisfies MessageShape<typeof cs>;
