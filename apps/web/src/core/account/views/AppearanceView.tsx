"use client";

import { Monitor, Moon, RotateCcw, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useId, useState } from "react";

import { accentOptions } from "@/core/appearance/accents";
import { useAppearanceStore } from "@/core/appearance/preferences";
import { Button } from "@/core/ui/actions/Button";
import { ChoiceGroup } from "@/core/ui/forms/ChoiceGroup";
import { SwitchField } from "@/core/ui/forms/Switch";
import { Section } from "@/core/ui/layout/Page";

import "../account.css";
import { AccountPage } from "../layout/AccountPage";

const themes = [
  { value: "light", label: "Světlý", icon: Sun },
  { value: "dark", label: "Tmavý", icon: Moon },
  { value: "system", label: "Podle systému", icon: Monitor },
];

export default function AppearanceView() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const state = useAppearanceStore();
  const id = useId();
  return (
    <AccountPage title="Vzhled a přístupnost">
      <section className="account-settings">
        <Section
          title="Barevný motiv"
          description="Vyberte si světlé, tmavé nebo automatické prostředí."
          actions={
            <Button
              variant="ghost"
              onClick={() => {
                state.reset();
                setTheme("system");
              }}
            >
              <RotateCcw size={15} aria-hidden="true" />
              Obnovit výchozí
            </Button>
          }
        >
          <ChoiceGroup
            label="Barevný motiv"
            value={mounted ? (theme ?? "system") : "system"}
            onChange={setTheme}
            disabled={!mounted}
            options={themes.map(({ value, label, icon: Icon }) => ({
              value,
              label,
              icon: <Icon size={19} aria-hidden="true" />,
            }))}
          />
        </Section>
        <Section
          title="Akcentní barva"
          description="Zvýrazní hlavní akce a aktivní ovládací prvky."
        >
          <ChoiceGroup
            label="Akcentní barva"
            value={state.accentColor}
            onChange={state.setAccentColor}
            options={accentOptions.map(({ value, label }) => ({
              value,
              label,
              icon: (
                <span
                  aria-hidden="true"
                  className="accent-swatch"
                  style={{ backgroundColor: `var(--swatch-${value})` }}
                />
              ),
            }))}
          />
        </Section>
        <Section
          title="Rozložení"
          description="Hustota upraví rozestupy, výšku formulářů i navigaci."
        >
          <div className="preference-groups">
            <div className="preference-field">
              <p>Hustota rozhraní</p>
              <ChoiceGroup
                label="Hustota rozhraní"
                value={state.density}
                onChange={state.setDensity}
                options={[
                  { value: "compact", label: "Kompaktní" },
                  { value: "standard", label: "Standardní" },
                  { value: "relaxed", label: "Prostorné" },
                ]}
              />
            </div>
            <div className="preference-field">
              <p>Šířka obsahu</p>
              <ChoiceGroup
                label="Šířka obsahu"
                value={state.contentWidth}
                onChange={state.setContentWidth}
                options={[
                  { value: "wide", label: "Celá pracovní plocha" },
                  { value: "focused", label: "Soustředěné zobrazení" },
                ]}
              />
            </div>
          </div>
          <SwitchField
            id={`${id}-sidebar`}
            label="Zúžený sidebar"
            description="V postranní navigaci zobrazí jen ikony agend."
            checked={state.sidebarCollapsed}
            onChange={state.setSidebarCollapsed}
          />
          <SwitchField
            id={`${id}-tabs`}
            label="Kompaktní záložky"
            description="Na stránkách se záložkami zobrazí jen jejich ikony."
            checked={state.tabsIconsOnly}
            onChange={state.setTabsIconsOnly}
          />
          <SwitchField
            id={`${id}-rows`}
            label="Vodicí pruhy v tabulkách"
            description="Usnadní sledování delších řádků."
            checked={state.stripedRows}
            onChange={state.setStripedRows}
          />
        </Section>
        <Section title="Písmo" description="Přizpůsobte čitelnost textu a podobu písma.">
          <div className="preference-groups">
            <div className="preference-field">
              <p>Velikost textu</p>
              <ChoiceGroup
                label="Velikost textu"
                value={state.textSize}
                onChange={state.setTextSize}
                options={[
                  { value: "sm", label: "Menší" },
                  { value: "md", label: "Výchozí" },
                  { value: "lg", label: "Větší" },
                ]}
              />
            </div>
            <div className="preference-field">
              <p>Rodina písma</p>
              <ChoiceGroup
                label="Rodina písma"
                value={state.fontFamily}
                onChange={state.setFontFamily}
                options={[
                  { value: "brand", label: "Jakarta" },
                  { value: "system", label: "Systémové písmo" },
                ]}
              />
            </div>
          </div>
        </Section>
        <Section
          title="Tvar prvků"
          description="Stejné zaoblení použijí tlačítka, formuláře i panely."
        >
          <ChoiceGroup
            label="Zaoblení"
            value={state.corners}
            onChange={state.setCorners}
            options={[
              { value: "subtle", label: "Jemné" },
              { value: "soft", label: "Standardní" },
              { value: "round", label: "Výrazné" },
            ]}
          />
        </Section>
        <Section
          title="Přístupnost"
          description="Upravte pohyb a zvýraznění rozhraní podle svých potřeb."
        >
          <SwitchField
            id={`${id}-motion`}
            label="Omezit animace"
            description="Zkrátí pohybové přechody. Respektuje se také nastavení vašeho systému."
            checked={state.reduceMotion}
            onChange={state.setReduceMotion}
          />
          <SwitchField
            id={`${id}-contrast`}
            label="Vyšší kontrast"
            description="Zvýrazní text a hranice ovládacích prvků."
            checked={state.highContrast}
            onChange={state.setHighContrast}
          />
        </Section>
      </section>
    </AccountPage>
  );
}
