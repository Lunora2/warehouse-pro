from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ...db import get_session
from ...models import User, Work
from ...schemas import WorkIn, WorkOut
from ...services.utils import money
from ..deps import get_current_user, require_roles

router = APIRouter(prefix="/works", tags=["works"])


@router.post("", response_model=WorkOut, status_code=status.HTTP_201_CREATED)
def create_work(
    payload: WorkIn,
    session: Session = Depends(get_session),
    _: User = Depends(require_roles("admin", "manager")),
) -> Work:
    work = Work(name=payload.name, price=money(payload.price))
    session.add(work)
    session.commit()
    session.refresh(work)
    return work


@router.get("", response_model=list[WorkOut])
def list_works(
    session: Session = Depends(get_session),
    _: User = Depends(get_current_user),
) -> list[Work]:
    return list(session.scalars(select(Work).order_by(Work.id)).all())
