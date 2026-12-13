from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from ...db import get_session
from ...models import User
from ...schemas import UserCreate, UserOut
from ...services import users
from ..deps import require_roles

router = APIRouter(prefix="/users", tags=["users"])


@router.post("", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreate,
    session: Session = Depends(get_session),
    _: User = Depends(require_roles("admin")),
) -> User:
    user = users.create_user(session, payload)
    session.commit()
    session.refresh(user)
    return user


@router.get("", response_model=list[UserOut])
def list_users(
    session: Session = Depends(get_session),
    _: User = Depends(require_roles("admin")),
) -> list[User]:
    return users.list_users(session)
