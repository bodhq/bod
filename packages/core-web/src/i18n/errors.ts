import type { MessageShape } from "./catalog";

export const cs = {
  "errors.AUTH_INVALID_CREDENTIALS": "Nesprávné přihlašovací údaje.",
  "errors.AUTH_ACCOUNT_LOCKED": "Účet je uzamčen kvůli příliš mnoha pokusům.",
  "errors.AUTH_UNAUTHENTICATED": "Nejste přihlášeni.",
  "errors.AUTH_LOGIN_UNAVAILABLE": "Přihlašování je dočasně nedostupné.",
  "errors.AUTH_SESSION_NOT_FOUND": "Relace nebyla nalezena.",
  "errors.AUTH_FORBIDDEN": "K této akci nemáte potřebné oprávnění.",
  "errors.AUTH_PASSWORD_CHANGE_REQUIRED": "Před pokračováním si změňte heslo.",
  "errors.RESOURCE_NOT_FOUND": "Požadovaný zdroj nebyl nalezen.",
  "errors.RESOURCE_CONFLICT": "Tato změna je v konfliktu s aktuálními daty.",
  "errors.MEDIA_FILE_TOO_LARGE": "Soubor je příliš velký.",
  "errors.MEDIA_UNSUPPORTED_TYPE": "Tento typ souboru není podporován.",
  "errors.MEDIA_UNSAFE_ARCHIVE":
    "Zkontrolujte obsah archivu. Nesmí být šifrovaný ani obsahovat další archivy. Po rozbalení může mít nejvýše 64 MiB a 2 000 položek.",
  "errors.MEDIA_SCAN_REJECTED": "Antivirová kontrola soubor odmítla. Soubor se neuložil.",
  "errors.MEDIA_SCAN_UNAVAILABLE":
    "Antivirová kontrola není dostupná. Soubor se neuložil. Zkuste to později.",
  "errors.MEDIA_UNAVAILABLE": "Úložiště souborů je dočasně nedostupné.",
  "errors.DATABASE_UNAVAILABLE": "Databáze je dočasně nedostupná.",
  "errors.INTERNAL_SERVER_ERROR": "Vnitřní chyba serveru.",
  "errors.VALIDATION_ERROR": "Neplatný formát odeslaných dat.",
  "errors.UNKNOWN_ERROR": "Neočekávaná chyba při komunikaci se serverem.",
  "errors.required": "Vyplňte toto pole.",
  "errors.invalid": "Zkontrolujte hodnotu tohoto pole.",
  "errors.noResponse": "Server nevrátil odpověď.",
  "errors.noData": "Server nevrátil očekávaná data.",
} as const;

export const en = {
  "errors.AUTH_INVALID_CREDENTIALS": "Incorrect sign-in details.",
  "errors.AUTH_ACCOUNT_LOCKED": "Your account is locked after too many attempts.",
  "errors.AUTH_UNAUTHENTICATED": "You are not signed in.",
  "errors.AUTH_LOGIN_UNAVAILABLE": "Sign-in is temporarily unavailable.",
  "errors.AUTH_SESSION_NOT_FOUND": "Session not found.",
  "errors.AUTH_FORBIDDEN": "You do not have permission to perform this action.",
  "errors.AUTH_PASSWORD_CHANGE_REQUIRED": "Change your password to continue.",
  "errors.RESOURCE_NOT_FOUND": "The requested resource was not found.",
  "errors.RESOURCE_CONFLICT": "This change conflicts with the current data.",
  "errors.MEDIA_FILE_TOO_LARGE": "The file is too large.",
  "errors.MEDIA_UNSUPPORTED_TYPE": "This file type is not supported.",
  "errors.MEDIA_UNSAFE_ARCHIVE":
    "Check the archive. Encrypted or nested archives are not allowed. The extracted limit is 64 MiB and 2,000 entries.",
  "errors.MEDIA_SCAN_REJECTED": "The antivirus scanner rejected this file. It was not saved.",
  "errors.MEDIA_SCAN_UNAVAILABLE":
    "Antivirus scanning is unavailable. The file was not saved. Try again later.",
  "errors.MEDIA_UNAVAILABLE": "File storage is temporarily unavailable.",
  "errors.DATABASE_UNAVAILABLE": "The service is temporarily unavailable.",
  "errors.INTERNAL_SERVER_ERROR": "An internal server error occurred.",
  "errors.VALIDATION_ERROR": "Check the submitted values.",
  "errors.UNKNOWN_ERROR": "An unexpected error occurred while contacting the server.",
  "errors.required": "Complete this field.",
  "errors.invalid": "Check the value of this field.",
  "errors.noResponse": "The server did not respond.",
  "errors.noData": "The server did not return the expected data.",
} satisfies MessageShape<typeof cs>;
