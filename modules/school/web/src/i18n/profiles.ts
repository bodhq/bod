import type { MessageShape } from "@bod/core";

export const cs = {
  "profiles.title": "Importní profily školy",
  "profiles.hint": "Profily nabízí server této školy. Před zápisem zkontrolujete náhled změn.",
  "profiles.empty": "Server nenabízí žádné importní profily.",
  "profiles.person": "Import osob z CSV",
  "profiles.role": "Role osoby",
  "profiles.coreMismatch": "Profil vyžaduje jinou verzi jádra. Škola používá verzi {{version}}.",
  "profiles.people": "Nové osoby",
  "profiles.description":
    "Server školy uloží osoby a jejich role. Žáky zapíše také do matriky. Účty ani zařazení do tříd nevytvoří.",
  "profiles.revision": "Revize profilu",
  "profiles.contract": "Verze kontraktu",
  "profiles.digest": "Otisk profilu",
  "profiles.version": "Požadovaná verze jádra",
  "profiles.permissions": "Požadovaná oprávnění",
  "profiles.dependencies": "Požadované agendy",
  "profiles.incompatible":
    "Tento profil nelze použít. Zkontrolujte verzi jádra, oprávnění a dostupnost požadovaných agend.",
  "profiles.unknown": "Tuto variantu profilu web nepodporuje.",
  "profiles.approve": "Použít revizi {{revision}} pro tento import",
  "profiles.columns":
    "Vložte CSV s hlavičkou {{columns}}. Do sloupce role patří student, teacher, employee, contact nebo parent.",
  "profiles.headers": "Sloupce musí odpovídat profilu. Zkontrolujte názvy, počet a oddělovač.",
};

export const en = {
  "profiles.title": "School import profiles",
  "profiles.hint": "Profiles come from this school's server. Review the changes before saving.",
  "profiles.empty": "The server offers no import profiles.",
  "profiles.person": "Import people from CSV",
  "profiles.role": "Person role",
  "profiles.coreMismatch":
    "This profile requires a different core version. The school uses {{version}}.",
  "profiles.people": "New people",
  "profiles.description":
    "The school server saves people and roles and adds students to the registry. It does not create accounts or class enrolments.",
  "profiles.revision": "Profile revision",
  "profiles.contract": "Contract version",
  "profiles.digest": "Profile digest",
  "profiles.version": "Required core version",
  "profiles.permissions": "Required permissions",
  "profiles.dependencies": "Required modules",
  "profiles.incompatible":
    "This profile is unavailable. Check the core version, permissions and required modules.",
  "profiles.unknown": "This profile variant is not supported on the web.",
  "profiles.approve": "Use revision {{revision}} for this import",
  "profiles.columns":
    "Paste CSV with the header {{columns}}. Use student, teacher, employee, contact or parent in the role column.",
  "profiles.headers":
    "The columns must match the profile. Check the names, number of columns and delimiter.",
} satisfies MessageShape<typeof cs>;
