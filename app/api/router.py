from fastapi import APIRouter

from .routers import auth, orders, parts, reports, users, works

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(auth.router)
api_router.include_router(users.router)
api_router.include_router(parts.router)
api_router.include_router(works.router)
api_router.include_router(orders.router)
api_router.include_router(reports.router)
