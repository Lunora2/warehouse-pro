from decimal import Decimal
from uuid import uuid4

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from ..core.exceptions import BadRequest, Conflict, NotFound
from ..models import Order, OrderItem, OrderStatusHistory, Part, Payment, StockMovement, Work
from ..schemas import ItemIn, OrderIn, PaymentIn
from .utils import money, quantity

ALLOWED = {
    "draft": {"confirmed", "cancelled"},
    "confirmed": {"in_progress", "cancelled"},
    "in_progress": {"ready", "cancelled"},
    "ready": {"paid", "cancelled"},
    "paid": set(),
    "cancelled": set(),
}


def get_order(session: Session, order_id: int, *, for_update: bool = False) -> Order:
    statement = (
        select(Order)
        .where(Order.id == order_id)
        .options(
            selectinload(Order.items),
            selectinload(Order.payments),
            selectinload(Order.status_history),
        )
    )
    if for_update:
        statement = statement.with_for_update()
    order = session.execute(statement).scalar_one_or_none()
    if order is None:
        raise NotFound(f"Order {order_id} not found")
    return order


def list_orders(session: Session, status: str | None, limit: int, offset: int) -> tuple[list[Order], int]:
    statement = select(Order)
    if status:
        statement = statement.where(Order.status == status)
    total = session.scalar(select(func.count()).select_from(statement.subquery()))
    items = session.scalars(statement.order_by(Order.id.desc()).limit(limit).offset(offset)).all()
    return list(items), int(total or 0)


def recalc(order: Order) -> None:
    parts = sum((item.total for item in order.items if item.kind == "part"), Decimal("0"))
    works = sum((item.total for item in order.items if item.kind == "work"), Decimal("0"))
    order.total_parts = money(parts)
    order.total_works = money(works)
    order.total = money(parts + works)


def add_history(session: Session, order: Order, from_status: str, to_status: str, comment: str, user_id: int) -> None:
    history = OrderStatusHistory(
        order_id=order.id,
        from_status=from_status,
        to_status=to_status,
        comment=comment,
        changed_by_id=user_id,
    )
    session.add(history)
    order.status_history.append(history)


def create_order(session: Session, payload: OrderIn, user_id: int) -> Order:
    order = Order(number=f"ORD-{uuid4().hex[:10].upper()}", **payload.model_dump(), created_by_id=user_id)
    session.add(order)
    session.flush()
    return order


def add_item(session: Session, order: Order, payload: ItemIn, user_id: int) -> OrderItem:
    if order.status in {"paid", "cancelled"}:
        raise Conflict("Items cannot be changed in this status", code="items_locked")
    if order.status == "ready" and payload.kind == "part":
        raise Conflict("Parts are already issued; add only work", code="items_locked")
    amount = quantity(payload.qty)
    if payload.kind == "part":
        if payload.part_id is None:
            raise BadRequest("part_id is required for kind=part")
        lock = order.status in {"confirmed", "in_progress"}
        part = session.get(Part, payload.part_id, with_for_update=lock)
        if part is None:
            raise NotFound(f"Part {payload.part_id} not found")
        if lock and part.available < amount:
            raise Conflict(
                f"Not enough available stock for {part.sku}: available {part.available}, need {amount}",
                code="insufficient_stock",
            )
        unit_price = money(payload.unit_price) if payload.unit_price is not None else money(part.sale_price)
        item = OrderItem(
            kind="part",
            part_id=part.id,
            name=part.name,
            qty=amount,
            unit_price=unit_price,
            total=money(unit_price * amount),
        )
    else:
        if payload.work_id is None:
            raise BadRequest("work_id is required for kind=work")
        work = session.get(Work, payload.work_id)
        if work is None:
            raise NotFound(f"Work {payload.work_id} not found")
        unit_price = money(payload.unit_price) if payload.unit_price is not None else money(work.price)
        item = OrderItem(
            kind="work",
            work_id=work.id,
            name=work.name,
            qty=amount,
            unit_price=unit_price,
            total=money(unit_price * amount),
        )
    order.items.append(item)
    recalc(order)
    if payload.kind == "part" and order.status in {"confirmed", "in_progress"}:
        part.reserved_qty = quantity(part.reserved_qty + amount)
        session.add(
            StockMovement(
                part_id=part.id,
                kind="reserve",
                qty_delta=Decimal("0"),
                reserved_delta=quantity(amount),
                unit_cost=money(part.purchase_price),
                order_id=order.id,
                comment=f"Reserve for {order.number} (added)",
                created_by_id=user_id,
            )
        )
    session.flush()
    return item


def remove_item(session: Session, order: Order, item_id: int) -> None:
    if order.status != "draft":
        raise Conflict("Items can be changed only in draft", code="items_locked")
    item = next((row for row in order.items if row.id == item_id), None)
    if item is None:
        raise NotFound("Order item not found")
    order.items.remove(item)
    recalc(order)
    session.flush()


def _confirm(session: Session, order: Order, user_id: int) -> None:
    if order.status != "draft":
        raise Conflict("Only draft order can be confirmed", code="invalid_transition")
    if not order.items:
        raise BadRequest("Order has no items", code="empty_order")
    for item in order.items:
        if item.kind != "part":
            continue
        part = session.get(Part, item.part_id, with_for_update=True)
        if part is None:
            raise NotFound(f"Part {item.part_id} not found")
        if part.available < item.qty:
            raise Conflict(
                f"Not enough available stock for {part.sku}: available {part.available}, need {item.qty}",
                code="insufficient_stock",
            )
    for item in order.items:
        if item.kind != "part":
            continue
        part = session.get(Part, item.part_id, with_for_update=True)
        part.reserved_qty = quantity(part.reserved_qty + item.qty)
        session.add(
            StockMovement(
                part_id=part.id,
                kind="reserve",
                qty_delta=Decimal("0"),
                reserved_delta=quantity(item.qty),
                unit_cost=money(part.purchase_price),
                order_id=order.id,
                comment=f"Reserve for {order.number}",
                created_by_id=user_id,
            )
        )
    order.status = "confirmed"


def _issue(session: Session, order: Order, user_id: int) -> None:
    if order.status != "in_progress":
        raise Conflict("Only in_progress order can be issued", code="invalid_transition")
    for item in order.items:
        if item.kind != "part":
            continue
        part = session.get(Part, item.part_id, with_for_update=True)
        if part is None:
            raise NotFound(f"Part {item.part_id} not found")
        if part.reserved_qty < item.qty:
            raise Conflict("Reserved quantity is less than order quantity", code="reservation_mismatch")
        part.reserved_qty = quantity(part.reserved_qty - item.qty)
        part.stock_qty = quantity(part.stock_qty - item.qty)
        session.add(
            StockMovement(
                part_id=part.id,
                kind="issue",
                qty_delta=quantity(-item.qty),
                reserved_delta=quantity(-item.qty),
                unit_cost=money(part.purchase_price),
                order_id=order.id,
                comment=f"Issue for {order.number}",
                created_by_id=user_id,
            )
        )
    order.status = "ready"


def _cancel(session: Session, order: Order, user_id: int, comment: str) -> None:
    if order.status == "paid":
        raise Conflict("Paid order cannot be cancelled", code="paid_order")
    if order.status == "cancelled":
        return
    if order.paid > 0:
        raise Conflict("Refund required before cancellation", code="refund_required")
    if order.status in {"confirmed", "in_progress"}:
        for item in order.items:
            if item.kind != "part":
                continue
            part = session.get(Part, item.part_id, with_for_update=True)
            part.reserved_qty = quantity(part.reserved_qty - item.qty)
            session.add(
                StockMovement(
                    part_id=part.id,
                    kind="release",
                    qty_delta=Decimal("0"),
                    reserved_delta=quantity(-item.qty),
                    unit_cost=money(part.purchase_price),
                    order_id=order.id,
                    comment=f"Release for {order.number}: {comment}",
                    created_by_id=user_id,
                )
            )
    elif order.status == "ready":
        for item in order.items:
            if item.kind != "part":
                continue
            part = session.get(Part, item.part_id, with_for_update=True)
            part.stock_qty = quantity(part.stock_qty + item.qty)
            session.add(
                StockMovement(
                    part_id=part.id,
                    kind="return",
                    qty_delta=quantity(item.qty),
                    reserved_delta=Decimal("0"),
                    unit_cost=money(part.purchase_price),
                    order_id=order.id,
                    comment=f"Return for {order.number}: {comment}",
                    created_by_id=user_id,
                )
            )
    order.status = "cancelled"


def set_status(session: Session, order: Order, target: str, user_id: int, comment: str = "") -> Order:
    previous = order.status
    if target == previous:
        return order
    if target == "cancelled" and previous == "paid":
        raise Conflict("Paid order cannot be cancelled", code="paid_order")
    if target not in ALLOWED[previous]:
        raise Conflict(f"Cannot change status {previous} -> {target}", code="invalid_transition")
    if target == "confirmed":
        _confirm(session, order, user_id)
    elif target == "ready":
        _issue(session, order, user_id)
    elif target == "cancelled":
        _cancel(session, order, user_id, comment)
    elif target == "paid":
        if order.paid < order.total:
            raise Conflict("Order is not fully paid", code="not_paid")
        order.status = "paid"
    else:
        order.status = target
    add_history(session, order, previous, order.status, comment, user_id)
    return order


def add_payment(session: Session, order: Order, payload: PaymentIn, user_id: int) -> Payment:
    if payload.idempotency_key:
        existing = session.scalar(select(Payment).where(Payment.idempotency_key == payload.idempotency_key))
        if existing is not None:
            if existing.order_id != order.id:
                raise Conflict("Idempotency key belongs to another order", code="idempotency_conflict")
            return existing
    if order.status not in {"confirmed", "in_progress", "ready"}:
        raise Conflict("Payment is not allowed in this status", code="payment_not_allowed")
    amount = money(payload.amount)
    if money(order.paid + amount) > order.total:
        raise BadRequest("Payment exceeds order total", code="overpayment")
    payment = Payment(
        order_id=order.id,
        amount=amount,
        method=payload.method,
        idempotency_key=payload.idempotency_key,
        created_by_id=user_id,
    )
    session.add(payment)
    order.payments.append(payment)
    order.paid = money(order.paid + amount)
    if order.status == "ready" and order.paid >= order.total:
        previous = order.status
        order.status = "paid"
        add_history(session, order, previous, "paid", "paid in full", user_id)
    session.flush()
    return payment
