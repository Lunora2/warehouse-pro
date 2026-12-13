from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from ...db import get_session
from ...models import Part, User
from ...schemas import AdjustIn, Page, PartIn, PartOut, StockIn
from ...services import parts
from ..deps import get_current_user, require_roles

router = APIRouter(prefix="/parts", tags=["parts"])


@router.post("", response_model=PartOut, status_code=status.HTTP_201_CREATED)
def create_part(
    payload: PartIn,
    session: Session = Depends(get_session),
    user: User = Depends(require_roles("admin", "manager")),
) -> Part:
    part = parts.create_part(session, payload, user.id)
    session.commit()
    session.refresh(part)
    return part


@router.get("", response_model=Page[PartOut])
def list_parts(
    query: str | None = None,
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    session: Session = Depends(get_session),
    _: User = Depends(get_current_user),
) -> dict:
    items, total = parts.list_parts(session, query, limit, offset)
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.get("/low-stock", response_model=list[PartOut])
def low_stock(
    session: Session = Depends(get_session),
    _: User = Depends(get_current_user),
) -> list[Part]:
    return parts.low_stock(session)


@router.get("/{part_id}", response_model=PartOut)
def get_part(
    part_id: int,
    session: Session = Depends(get_session),
    _: User = Depends(get_current_user),
) -> Part:
    return parts.get_part(session, part_id)


@router.post("/{part_id}/receipt", response_model=PartOut)
def receive_stock(
    part_id: int,
    payload: StockIn,
    session: Session = Depends(get_session),
    user: User = Depends(require_roles("admin", "warehouse")),
) -> Part:
    part = parts.get_part(session, part_id, for_update=True)
    parts.receive_stock(
        session,
        part,
        parts.quantity(payload.qty),
        parts.money(payload.unit_cost),
        payload.comment,
        user.id,
    )
    session.commit()
    session.refresh(part)
    return part


@router.post("/{part_id}/adjust", response_model=PartOut)
def adjust_stock(
    part_id: int,
    payload: AdjustIn,
    session: Session = Depends(get_session),
    user: User = Depends(require_roles("admin", "warehouse")),
) -> Part:
    part = parts.get_part(session, part_id, for_update=True)
    parts.adjust_stock(session, part, parts.quantity(payload.qty), payload.comment, user.id)
    session.commit()
    session.refresh(part)
    return part
