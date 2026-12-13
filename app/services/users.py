from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.exceptions import Conflict, Unauthorized
from ..core.security import hash_password, verify_password
from ..models import User
from ..schemas import UserCreate


def get_by_email(session: Session, email: str) -> User | None:
    return session.scalar(select(User).where(User.email == email.lower()))


def create_user(session: Session, payload: UserCreate) -> User:
    if get_by_email(session, payload.email) is not None:
        raise Conflict("Email already exists", code="email_exists")
    user = User(
        email=payload.email.lower(),
        password_hash=hash_password(payload.password),
        role=payload.role,
    )
    session.add(user)
    session.flush()
    return user


def authenticate(session: Session, email: str, password: str) -> User:
    user = get_by_email(session, email)
    if user is None or not verify_password(password, user.password_hash):
        raise Unauthorized("Invalid email or password")
    if not user.is_active:
        raise Unauthorized("User is inactive")
    return user


def bootstrap_admin(session: Session, payload: UserCreate) -> User:
    if session.scalar(select(User.id).limit(1)) is not None:
        raise Conflict("Bootstrap already completed", code="already_bootstrapped")
    admin_payload = payload.model_copy(update={"role": "admin"})
    return create_user(session, admin_payload)


def list_users(session: Session) -> list[User]:
    return list(session.scalars(select(User).order_by(User.id)).all())
