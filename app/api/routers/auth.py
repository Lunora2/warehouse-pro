from fastapi import APIRouter, Depends
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from ...core.security import create_access_token
from ...db import get_session
from ...models import User
from ...schemas import Token, UserCreate, UserOut
from ...services import users
from ..deps import get_current_user

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/bootstrap", response_model=UserOut, status_code=201)
def bootstrap(payload: UserCreate, session: Session = Depends(get_session)) -> User:
    user = users.bootstrap_admin(session, payload)
    session.commit()
    session.refresh(user)
    return user


@router.post("/login", response_model=Token)
def login(
    form: OAuth2PasswordRequestForm = Depends(),
    session: Session = Depends(get_session),
) -> Token:
    user = users.authenticate(session, form.username, form.password)
    return Token(access_token=create_access_token(str(user.id), user.role))


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)) -> User:
    return user
