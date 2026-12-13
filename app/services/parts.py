from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core.exceptions import Conflict, NotFound
from ..models import Part, StockMovement
from ..schemas import PartIn, StockReport
from .utils import money, quantity


def get_part(session: Session, part_id: int, *, for_update: bool = False) -> Part:
    part = session.get(Part, part_id, with_for_update=for_update) if for_update else session.get(Part, part_id)
    if part is None:
        raise NotFound(f"Part {part_id} not found")
    return part


def list_parts(session: Session, query: str | None, limit: int, offset: int) -> tuple[list[Part], int]:
    statement = select(Part)
    if query:
        statement = statement.where(Part.name.ilike(f"%{query}%") | Part.sku.ilike(f"%{query}%"))
    total = session.scalar(select(func.count()).select_from(statement.subquery()))
    items = session.scalars(statement.order_by(Part.id).limit(limit).offset(offset)).all()
    return list(items), int(total or 0)


def low_stock(session: Session) -> list[Part]:
    statement = select(Part).where((Part.stock_qty - Part.reserved_qty) <= Part.min_qty).order_by(Part.stock_qty)
    return list(session.scalars(statement).all())


def create_part(session: Session, payload: PartIn, user_id: int) -> Part:
    if session.scalar(select(Part).where(Part.sku == payload.sku)) is not None:
        raise Conflict("SKU already exists", code="sku_exists")
    part = Part(
        sku=payload.sku,
        name=payload.name,
        unit=payload.unit,
        purchase_price=money(payload.purchase_price),
        sale_price=money(payload.sale_price),
        min_qty=quantity(payload.min_qty),
        location=payload.location,
        stock_qty=Decimal("0"),
        reserved_qty=Decimal("0"),
    )
    session.add(part)
    session.flush()
    if payload.stock_qty > 0:
        receive_stock(session, part, quantity(payload.stock_qty), money(payload.purchase_price), "initial", user_id)
    return part


def receive_stock(
    session: Session,
    part: Part,
    amount: Decimal,
    unit_cost: Decimal,
    comment: str,
    user_id: int,
) -> Part:
    part.stock_qty = quantity(part.stock_qty + amount)
    session.add(
        StockMovement(
            part_id=part.id,
            kind="receipt",
            qty_delta=quantity(amount),
            reserved_delta=Decimal("0"),
            unit_cost=money(unit_cost),
            comment=comment,
            created_by_id=user_id,
        )
    )
    return part


def adjust_stock(
    session: Session,
    part: Part,
    new_qty: Decimal,
    comment: str,
    user_id: int,
) -> Part:
    if new_qty < part.reserved_qty:
        raise Conflict("Stock cannot be below reserved quantity", code="reserved_conflict")
    delta = quantity(new_qty - part.stock_qty)
    part.stock_qty = quantity(new_qty)
    session.add(
        StockMovement(
            part_id=part.id,
            kind="adjustment",
            qty_delta=delta,
            reserved_delta=Decimal("0"),
            unit_cost=money(part.purchase_price),
            comment=comment,
            created_by_id=user_id,
        )
    )
    return part


def stock_report(session: Session) -> StockReport:
    parts = list(session.scalars(select(Part)).all())
    stock_value = sum((part.stock_qty * part.purchase_price for part in parts), Decimal("0"))
    reserved_value = sum((part.reserved_qty * part.purchase_price for part in parts), Decimal("0"))
    low = sum(1 for part in parts if part.stock_qty - part.reserved_qty <= part.min_qty)
    return StockReport(
        parts_count=len(parts),
        stock_value=money(stock_value),
        reserved_value=money(reserved_value),
        low_stock_count=low,
    )
