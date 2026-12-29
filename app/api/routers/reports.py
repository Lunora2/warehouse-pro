from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ...db import get_session
from ...models import User
from ...schemas import RevenueReport, StockReport
from ...services import parts, reports
from ..deps import get_current_user

router = APIRouter(prefix="/reports", tags=["reports"])


@router.get("/stock", response_model=StockReport)
def stock_report(
    session: Session = Depends(get_session),
    _: User = Depends(get_current_user),
) -> StockReport:
    return parts.stock_report(session)


@router.get("/revenue", response_model=RevenueReport)
def revenue_report(
    days: int = Query(14, ge=1, le=90),
    session: Session = Depends(get_session),
    _: User = Depends(get_current_user),
) -> RevenueReport:
    return reports.revenue_report(session, days)
