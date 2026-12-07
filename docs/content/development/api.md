---
title: HTTP API
description: Kde najít skutečné endpointy a jak držet frontendové kontrakty v souladu s API.
---

Autoritativním popisem HTTP rozhraní je
[OpenAPI schéma](../../../apps/api/schema/openapi.json). Frontend z něj generuje
balíček `@bod/api-client`; generované soubory se ručně neupravují.

## Prohlížení endpointů

V lokálním vývojovém prostředí lze otevřít interaktivní dokumentaci FastAPI
na [localhost:8000/docs](http://localhost:8000/docs). Vyžaduje spuštěné API.
Adresa platí pro místní vývoj; veřejnou cestu v produkci určuje nasazení a proxy.

U konkrétní školní instalace jsou aktivní jen endpointy nainstalovaných agend.
Zdrojové OpenAPI schéma pro vývoj může obsahovat více agend než daná škola používá.

## Změna kontraktu

```sh
pnpm gen:api
```

Tento příkaz exportuje schéma z API a vytvoří klienta. Při pouhém použití
již zkontrolovaného schématu stačí:

```sh
pnpm gen:client
```

V aplikaci používejte společný klient a adaptéry vlastníka agendy. Odpovědi API
nepatří do sdílených vizuálních primitiv.

## Přístupy a chyby

Přihlášení nestačí k povolení libovolné operace. API ověřuje roli, oprávnění
a příslušný školní kontext. Stejná pravidla musí respektovat vlastní agenda.

Chyby mají strukturovaný kód a vysvětlení. Společný klient překládá známé obecné
chyby, konkrétní doménové vysvětlení zachovává. Nové doménové kontrakty
dokumentujte u jejich vlastníka společně s příklady.

