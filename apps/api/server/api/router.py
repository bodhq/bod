from fastapi import APIRouter

from server.core.access.router import admin_router, profile_router
from server.core.auth.router import router as auth_router
from server.core.modules import installed, routers
from server.core.users.avatar_router import router as avatar_router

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
