from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..models import Order, Payment
from ..schemas import RevenueByMethod, RevenueDay, RevenueReport
from .utils import money

METHODS = ("cash", "card", "transfer")


def revenue_report(session: Session, days: int = 14) -> RevenueReport:
    days = max(1, min(90, days))
    today = datetime.now(UTC).replace(tzinfo=None).date()
    start = today - timedelta(days=days - 1)
    start_dt = datetime.combine(start, datetime.min.time())

    rows = session.execute(
        select(func.date(Payment.created_at), Payment.method, func.sum(Payment.amount))
        .where(Payment.created_at >= start_dt)
        .group_by(func.date(Payment.created_at), Payment.method)
    ).all()

    daily_map: dict[str, dict[str, Decimal]] = {}
    for day, method, total in rows:
        key = str(day)
        daily_map.setdefault(key, {method_name: Decimal("0") for method_name in METHODS})
        if method in daily_map[key]:
            daily_map[key][method] += Decimal(total or 0)

    by_method = {method_name: Decimal("0") for method_name in METHODS}
    daily: list[RevenueDay] = []
    for offset in range(days):
        current = start + timedelta(days=offset)
        key = current.isoformat()
        values = daily_map.get(key, {method_name: Decimal("0") for method_name in METHODS})
        for method_name in METHODS:
            by_method[method_name] += values[method_name]
        daily.append(
            RevenueDay(
                date=key,
                cash=money(values["cash"]),
                card=money(values["card"]),
                transfer=money(values["transfer"]),
                total=money(values["cash"] + values["card"] + values["transfer"]),
            )
        )

    total_revenue = money(sum(by_method.values()))
    payments_count = int(
        session.scalar(
            select(func.count(Payment.id)).where(Payment.created_at >= start_dt)
        )
        or 0
    )
    paid_orders_count = int(
        session.scalar(select(func.count(Order.id)).where(Order.status == "paid")) or 0
    )
    outstanding_raw = session.scalar(
        select(func.coalesce(func.sum(Order.total - Order.paid), 0)).where(
            Order.status.notin_(["paid", "cancelled"])
        )
    )
    average_payment = money(total_revenue / payments_count) if payments_count else Decimal("0")

    return RevenueReport(
        total_revenue=total_revenue,
        payments_count=payments_count,
        average_payment=average_payment,
        paid_orders_count=paid_orders_count,
        outstanding=money(outstanding_raw or 0),
        by_method=RevenueByMethod(
            cash=money(by_method["cash"]),
            card=money(by_method["card"]),
            transfer=money(by_method["transfer"]),
        ),
        daily=daily,
    )
