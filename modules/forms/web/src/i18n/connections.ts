import type { MessageShape } from "@bod/core";

export const cs = {
  "context.title": "Vazby formuláře",
  "context.hint": "Konkrétní hodina a komunikační kanál této verze formuláře.",
  "context.lesson": "Hodina",
  "context.channel": "Kanál",
  "context.linked": "Propojeno",
  "context.unlinked": "Bez vazby",
  "context.unavailable": "Bez dostupné vazby",
  "context.created": "Propojeno dne",
  "context.openMessages": "Přejít do zpráv",
  "context.empty": "Formulář nemá propojenou hodinu ani kanál.",
  "context.add": "Propojit formulář",
  "context.save": "Uložit propojení",
  "context.choose": "Vyberte alespoň hodinu nebo kanál.",
  "context.validationHint":
    "Všichni příjemci formuláře musí patřit do vybrané hodiny. Členové kanálu musí být mezi příjemci formuláře. Shodu při uložení ověří server.",
  "context.permanentHint":
    "Vazby se ukládají společně a pouze jednou. Po uložení je tato verze neumožňuje měnit ani doplnit.",
} as const;

export const en = {
  "context.title": "Form connections",
  "context.hint": "The specific lesson and communication channel for this form version.",
  "context.lesson": "Lesson",
  "context.channel": "Channel",
  "context.linked": "Connected",
  "context.unlinked": "Not connected",
  "context.unavailable": "No accessible connection",
  "context.created": "Connected on",
  "context.openMessages": "Go to messages",
  "context.empty": "This form has no connected lesson or channel.",
  "context.add": "Connect form",
  "context.save": "Save connections",
  "context.choose": "Choose at least a lesson or a channel.",
  "context.validationHint":
    "All form recipients must belong to the selected lesson. Channel members must be among the form recipients. The server validates this when saving.",
  "context.permanentHint":
    "Connections are saved together, once only. This version does not support changing or adding connections afterwards.",
} satisfies MessageShape<typeof cs>;
