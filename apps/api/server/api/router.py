from bod_core.access.router import admin_router, profile_router
from bod_core.auth.router import router as auth_router
from bod_core.modules import core_version, definitions, installed, plugins, routers
from bod_core.users.avatar_router import router as avatar_router
from fastapi import APIRouter

api_router = APIRouter()
for router in routers():
    api_router.include_router(router)


@api_router.get("/system/modules", tags=["system"])
def installed_modules() -> dict[str, list[str]]:
    return {"modules": list(installed)}


api_router.include_router(auth_router)
api_router.include_router(admin_router)
api_router.include_router(profile_router)
api_router.include_router(avatar_router)


@api_router.get("/system/plugins", tags=["system"])
def plugin_catalog() -> dict[str, object]:
    return {
        "core_version": core_version,
        "modules": [
            {
                "id": identifier,
                "version": plugins[identifier].version,
                "title": definitions[identifier]["title"],
                "requires": definitions[identifier]["requires"],
                "entry": (
                    f"/modules/{identifier}/{plugins[identifier].version}/"
                    "mf-manifest.json"
                ),
                "roles": definitions[identifier].get("roles", {}),
                "role_contexts": definitions[identifier].get("role_contexts", {}),
            }
            for identifier in installed
        ],
    }
