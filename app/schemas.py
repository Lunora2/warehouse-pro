from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

UserRole = Literal["admin", "manager", "warehouse", "cashier"]
PaymentMethod = Literal["cash", "card", "transfer"]


class UserCreate(BaseModel):
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=8, max_length=128)
    role: UserRole = "manager"


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    role: str
    is_active: bool
    created_at: datetime


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class PartIn(BaseModel):
    sku: str = Field(min_length=2, max_length=64)
    name: str = Field(min_length=2, max_length=200)
    unit: str = Field(default="шт", max_length=16)
    purchase_price: Decimal = Field(default=Decimal("0"), ge=0)
    sale_price: Decimal = Field(default=Decimal("0"), ge=0)
    stock_qty: Decimal = Field(default=Decimal("0"), ge=0)
    min_qty: Decimal = Field(default=Decimal("0"), ge=0)
    location: str = Field(default="", max_length=64)


class PartOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    sku: str
    name: str
    unit: str
    purchase_price: Decimal
    sale_price: Decimal
    stock_qty: Decimal
    reserved_qty: Decimal
    available: Decimal
    min_qty: Decimal
    location: str
    created_at: datetime
    updated_at: datetime


class StockIn(BaseModel):
    qty: Decimal = Field(gt=0)
    unit_cost: Decimal = Field(default=Decimal("0"), ge=0)
    comment: str = Field(default="", max_length=255)


class AdjustIn(BaseModel):
    qty: Decimal = Field(ge=0)
    comment: str = Field(default="", max_length=255)


class WorkIn(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    price: Decimal = Field(default=Decimal("0"), ge=0)


class WorkOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    price: Decimal
    is_active: bool


class OrderIn(BaseModel):
    customer_name: str = Field(default="", max_length=200)
    customer_phone: str = Field(default="", max_length=32)
    notes: str = Field(default="", max_length=2000)


class ItemIn(BaseModel):
    kind: Literal["part", "work"]
    part_id: int | None = None
    work_id: int | None = None
    qty: Decimal = Field(default=Decimal("1"), gt=0)
    unit_price: Decimal | None = Field(default=None, ge=0)


class ItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    kind: str
    part_id: int | None
    work_id: int | None
    name: str
    qty: Decimal
    unit_price: Decimal
    total: Decimal


class PaymentIn(BaseModel):
    amount: Decimal = Field(gt=0)
    method: PaymentMethod = "cash"
    idempotency_key: str | None = Field(default=None, max_length=64)


class PaymentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    amount: Decimal
    method: str
    idempotency_key: str | None
    created_at: datetime


class StatusIn(BaseModel):
    status: Literal["confirmed", "in_progress", "ready", "paid", "cancelled"]
    comment: str = Field(default="", max_length=255)


class StatusHistoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    from_status: str
    to_status: str
    comment: str
    created_at: datetime


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    number: str
    customer_name: str
    customer_phone: str
    status: str
    notes: str
    total_parts: Decimal
    total_works: Decimal
    total: Decimal
    paid: Decimal
    balance: Decimal
    created_at: datetime
    updated_at: datetime
    items: list[ItemOut] = []
    payments: list[PaymentOut] = []
    status_history: list[StatusHistoryOut] = []


class Page[T](BaseModel):
    items: list[T]
    total: int
    limit: int
    offset: int


class StockReport(BaseModel):
    parts_count: int
    stock_value: Decimal
    reserved_value: Decimal
    low_stock_count: int


class RevenueByMethod(BaseModel):
    cash: Decimal
    card: Decimal
    transfer: Decimal


class RevenueDay(BaseModel):
    date: str
    cash: Decimal
    card: Decimal
    transfer: Decimal
    total: Decimal


class RevenueReport(BaseModel):
    total_revenue: Decimal
    payments_count: int
    average_payment: Decimal
    paid_orders_count: int
    outstanding: Decimal
    by_method: RevenueByMethod
    daily: list[RevenueDay]
