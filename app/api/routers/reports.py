from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ...db import get_session
from ...models import User
from ...schemas import StockReport
from ...services import parts
from ..deps import get_current_user

router = APIRouter(prefix="/reports", tags=["reports"])


@router.get("/stock", response_model=StockReport)
def stock_report(
    session: Session = Depends(get_session),
    _: User = Depends(get_current_user),
) -> StockReport:
    return parts.stock_report(session)
