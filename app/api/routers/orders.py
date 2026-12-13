from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from ...db import get_session
from ...models import Order, User
from ...schemas import ItemIn, OrderIn, OrderOut, Page, PaymentIn, StatusIn
from ...services import orders
from ..deps import get_current_user, require_roles

router = APIRouter(prefix="/orders", tags=["orders"])


@router.post("", response_model=OrderOut, status_code=status.HTTP_201_CREATED)
def create_order(
    payload: OrderIn,
    session: Session = Depends(get_session),
    user: User = Depends(require_roles("admin", "manager")),
) -> Order:
    order = orders.create_order(session, payload, user.id)
    session.commit()
    return orders.get_order(session, order.id)


@router.get("", response_model=Page[OrderOut])
def list_orders(
    status_filter: str | None = Query(None, alias="status"),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    session: Session = Depends(get_session),
    _: User = Depends(get_current_user),
) -> dict:
    items, total = orders.list_orders(session, status_filter, limit, offset)
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.get("/{order_id}", response_model=OrderOut)
def get_order(
    order_id: int,
    session: Session = Depends(get_session),
    _: User = Depends(get_current_user),
) -> Order:
    return orders.get_order(session, order_id)


@router.post("/{order_id}/items", response_model=OrderOut)
def add_item(
    order_id: int,
    payload: ItemIn,
    session: Session = Depends(get_session),
    user: User = Depends(require_roles("admin", "manager")),
) -> Order:
    order = orders.get_order(session, order_id, for_update=True)
    orders.add_item(session, order, payload, user.id)
    session.commit()
    return orders.get_order(session, order_id)


@router.delete("/{order_id}/items/{item_id}", response_model=OrderOut)
def remove_item(
    order_id: int,
    item_id: int,
    session: Session = Depends(get_session),
    user: User = Depends(require_roles("admin", "manager")),
) -> Order:
    order = orders.get_order(session, order_id, for_update=True)
    orders.remove_item(session, order, item_id)
    session.commit()
    return orders.get_order(session, order_id)


@router.post("/{order_id}/status", response_model=OrderOut)
def set_status(
    order_id: int,
    payload: StatusIn,
    session: Session = Depends(get_session),
    user: User = Depends(require_roles("admin", "manager")),
) -> Order:
    order = orders.get_order(session, order_id, for_update=True)
    orders.set_status(session, order, payload.status, user.id, payload.comment)
    session.commit()
    return orders.get_order(session, order_id)


@router.post("/{order_id}/payments", response_model=OrderOut)
def add_payment(
    order_id: int,
    payload: PaymentIn,
    session: Session = Depends(get_session),
    user: User = Depends(require_roles("admin", "cashier")),
) -> Order:
    order = orders.get_order(session, order_id, for_update=True)
    orders.add_payment(session, order, payload, user.id)
    session.commit()
    return orders.get_order(session, order_id)
