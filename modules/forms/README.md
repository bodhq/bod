# Formuláře

Umožňuje připravit formulář, zveřejnit konkrétní verzi a sledovat odpovědi oslovených uživatelů.

Respondent může uložit koncept a později odpověď odeslat. Autor může vyexportovat odpovědi vybrané verze do CSV.

## Dostupnost a závislosti

| Vlastnost        | Hodnota                               |
| ---------------- | ------------------------------------- |
| Rozhraní         | API a [webové rozhraní](web/src/)     |
| Přímé závislosti | [Evidence školy](../school/README.md) |
| Identifikátor    | [`forms`](module.json)                |

## Kde začít

Rozsah odpovědi závisí na přihlášeném uživateli.

```http
GET /api/v1/forms
```

| Oblast                      | Zdrojový kód                                             |
| --------------------------- | -------------------------------------------------------- |
| Hlavní operace              | [`router.py`](api/bod_forms/router.py)                   |
| Příprava a zveřejnění verzí | [`versions.py`](api/bod_forms/versions.py)               |
| Výběr a export odpovědí     | [`response_export.py`](api/bod_forms/response_export.py) |

## Oprávnění

| Klíč            | Co umožňuje                    |
| --------------- | ------------------------------ |
| `forms.read`    | Číst vlastní formuláře         |
| `forms.respond` | Odpovídat na vlastní formuláře |
| `forms.write`   | Vytvářet školní formuláře      |
| `forms.manage`  | Spravovat školní formuláře     |

[Přehled agend](../README.md) | [Práce s API](../../docs/content/development/api.md) | [Architektura backendu](../../docs/content/development/architecture.md#jak-najít-kód-backendu)
