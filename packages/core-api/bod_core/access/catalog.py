"""Core owns identity permissions; agendas contribute their own grants and role
defaults."""

from bod_core.modules import definitions

ADMIN_PERMISSIONS = {"users.manage", "roles.manage", "audit.read"}
PERSON_PERMISSIONS = {"people.manage", "accounts.issue", "accounts.roles.assign"}
PROFILE_PERMISSIONS = {"profile.self.read", "profile.self.update"}
PERMISSIONS = {
    "media.upload": "Nahrávat a připojovat soubory",
    "people.manage": "Vést evidenci osob bez přihlašovacího účtu",
    "accounts.issue": "Vydávat a odvolávat pozvánky k přístupu",
    "accounts.roles.assign": "Přidělovat bezpečné role evidovaným osobám",
    "profile.self.read": "Číst vlastní profil",
    "profile.self.update": "Upravit vlastní osobní údaje",
    "users.manage": "Vytvářet, upravovat a spravovat účty",
    "roles.manage": "Spravovat role a jejich oprávnění",
    "audit.read": "Číst auditní záznamy",
}
DEFAULT_ROLES: dict[str, tuple[str, set[str]]] = {
    "admin": (
        "Administrátor",
        PROFILE_PERMISSIONS | ADMIN_PERMISSIONS | PERSON_PERMISSIONS,
    ),
}
DEFAULT_ROLE_CONTEXTS: dict[str, str | None] = {"admin": None}
for manifest in definitions.values():
    for code, label in manifest.get("permissions", {}).items():
        if code in PERMISSIONS:
            raise RuntimeError(f"Duplicitní vlastník oprávnění: {code}")
        PERMISSIONS[code] = label
    for code, role in manifest.get("roles", {}).items():
        if "context" in role:
            DEFAULT_ROLE_CONTEXTS[code] = role["context"]
        title, permissions = DEFAULT_ROLES.get(code, (role["title"], set()))
        DEFAULT_ROLES[code] = (title, permissions | set(role["permissions"]))
