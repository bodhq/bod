---
title: První nastavení školy
description: Od prvního přihlášení správce přes školní rok a účty až k první výuce.
---

Po instalaci otevřete adresu školy a přihlaste se údaji od správce serveru.
Dočasné heslo nahraďte vlastním heslem, které má alespoň 12 znaků. Aplikace
potom otevře přehled školy.

## Přístup ke školním agendám

Výchozí role Administrátor spravuje účty a oprávnění. Přístup ke školním
agendám přiděluje samostatně. Pokud na přehledu vidíte výzvu ke zpřístupnění
agend, otevřete **Nastavit oprávnění**, upravte roli Administrátor a vyberte
potřebná oprávnění: správu evidence školy, správu učeben a přípravu rozvrhu.
Pro publikování rozvrhu přidejte také oprávnění k jeho publikaci.

Změna role platí pro všechny její uživatele. Běžným pracovníkům přidělujte
pouze oprávnění potřebná pro jejich práci. Novou roli vytvořte, pokud má mít
část pracovníků odlišný přístup. Oprávnění vlastní role se po uložení obnoví.

## Rok, účty a třídy

1. V **Přípravě školy** založte školní rok. Název a obvyklé období od září
   do srpna jsou předvyplněné; upravte je podle školy.
2. Založte učitelské účty. Ve správě přístupů zvolte
   **Vytvořit nové účty**, vyberte roli a vložte seznam z tabulky.
3. Sloupce vkládejte v pořadí **přihlašovací jméno, jméno, příjmení,
   e-mail, telefon**, oddělené tabulátorem. Jeden řádek odpovídá jednomu
   člověku, nejvýše 100 na jedno vytvoření. Funguje i samotné přihlašovací
   jméno na každém řádku. Hlavičku tabulky nevkládejte.
4. Zkontrolujte náhled a vytvořte účty. Stáhněte dočasná hesla a každému
   člověku předejte pouze jeho vlastní údaje. Před další skupinou přihlašovací
   údaje skryjte. Uživatel si při prvním přihlášení nastaví vlastní heslo.
5. Žáky, rodiče a třídy můžete přidat společným importem popsaným níže.
   Samostatnou třídu založíte ve **Škole → Třídy**, kde vyberete třídního učitele. Po
   založení se otevře seznam třídy. Přidejte její žáky hromadným výběrem;
   výchozí zařazení platí pro celý školní rok.

Rodičovské účty lze založit stejným hromadným postupem s rolí Rodič. V části
**Žáci a rodiče** vyberte u žáka **Upravit rodiče**, označte odpovídající
rodiče a uložte. Jeden rodič může mít více dětí. Odebrání přiřazení nemaže
rodičovský účet.

## Hromadný nástup žáků a rodičů

Pokud máte seznam žáků včetně tříd a rodičů, otevřete ve **Škole → Třídy**
**Importovat žáky a rodiče**. Stejná akce je dostupná v přehledu **Žáci a rodiče**.
Nejprve vyberte správný školní rok.

Stáhněte vzor tabulky a upravte ho. Sloupce jsou přihlašovací jméno žáka,
jméno, příjmení, třída, přihlašovací jméno rodiče, jméno rodiče, příjmení rodiče,
e-mail a telefon rodiče. Vložte nejvýše 100 řádků oddělených tabulátory; hlavičku
staženého vzoru můžete ponechat. U nových účtů vyplňte jméno a příjmení.

Rodičovské sloupce můžete nechat prázdné. Pro dva rodiče zopakujte řádek žáka
s jiným rodičem. U sourozenců použijte stejné přihlášení rodiče. Účty se párují
výhradně podle přihlašovacího jména. Shodné příjmení nebo e-mail nejsou důvodem
pro sloučení osob.

V náhledu uvidíte nové účty, třídy a přiřazení. Existující účty si zachovají
osobní údaje, role a hesla. U vlastních školních rolí je k jejich ověření
potřeba také přístup správce importu ke katalogu rolí. Rozporné údaje, nesprávná role nebo jiné zařazení
žáka brání uložení; opravte označené řádky. Nové třídy vzniknou bez ročníku
a třídního učitele, které doplníte následně v jejich detailu. Zařazení žáků
platí pro celý zvolený školní rok.

Po potvrzení sledujte průběh a okno nezavírejte. Nové přihlašovací údaje si
stáhněte. Pokud se ukládání přeruší, dokončené změny zůstávají zachované:
aktualizujte náhled a potvrďte zbývající kroky. Stejný seznam lze znovu
zkontrolovat bez vytváření duplicit. Pokud server vytvořil účet, ale odpověď
s dočasným heslem se ztratila, vydejte mu nové heslo ve správě účtů.

## Podklady výuky

- Založte předměty s názvem a zkratkou.
- Ve výukových skupinách zvolte pro běžnou výuku **Použít celou třídu**.
  Členství pak sleduje zařazení žáků do třídy. Dělení nebo ruční výběr
  používejte pro výuku, která má jiné složení.
- V učebnách nejprve založte typ prostoru, například běžnou učebnu. Potom
  přidejte místnosti s kapacitou. Budovy a jejich plány jsou nepovinné.

## První rozvrh

V přípravě rozvrhu založte pracovní plán pro školní rok. Pro běžné opakování
stačí jeden typ týdne, například A, a opakování **Každý týden A**. Uložte ho.

V úvazcích propojte skupinu, předmět a učitele a nastavte počet hodin týdně.
Ve zvonění založte nové zvonění, otevřete ho a pomocí **Připravit celý den**
vytvořte hodiny a přestávky. Před uložením zkontrolujte náhled.

Na plátně vytvořte návrh rozvrhu s tímto zvoněním. Vyberte výuku ze zásobníku,
klikněte na volnou hodinu, zvolte učebnu a uložte. V části Kontrola spusťte
**Ověřit celý návrh a publikovat**. Server ověří celý návrh; publikaci ještě
výslovně potvrdíte. Publikovaný návrh uzamkne své podklady. Pro další úpravy
vytvořte kopii podle možností přípravy rozvrhu.

Příprava školy na přehledu se průběžně aktualizuje. Kontroluje přítomnost
základních podkladů; úplnost výuky a kolize ověřuje kontrola rozvrhu.
