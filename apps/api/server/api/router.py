from bod_core.access.router import admin_router, profile_router
from bod_core.auth.router import router as auth_router
from bod_core.auth.routes.identity import router as identity_router
from bod_core.auth.routes.methods import router as methods_router
from bod_core.media.router import router as media_router
from bod_core.modules import core_version, definitions, installed, plugins, routers
from bod_core.notifications.router import router as notifications_router
from bod_core.operations.router import router as operations_router
from bod_core.operations.routes.configuration import router as configuration_router
from bod_core.people.router import router as people_router
from bod_core.people.routes.accounts import router as accounts_router
from bod_core.privacy.router import router as privacy_router
from bod_core.users.router import router as avatar_router
from fastapi import APIRouter

from .community import router as community_router

api_router = APIRouter()
for router in routers():
    api_router.include_router(router)


@api_router.get("/system/modules", tags=["system"])
def installed_modules() -> dict[str, list[str]]:
    return {"modules": list(installed)}


for router in (
    community_router,
    auth_router,
    identity_router,
    methods_router,
    admin_router,
    profile_router,
    avatar_router,
    notifications_router,
    media_router,
    configuration_router,
    privacy_router,
    operations_router,
):
    api_router.include_router(router)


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
            if definitions[identifier].get("web", {}).get("enabled", True)
        ],
    }


for router in (people_router, accounts_router):
    api_router.include_router(router)
