from decimal import Decimal

MONEY = Decimal("0.01")
QUANTITY = Decimal("0.001")


def money(value) -> Decimal:
    return Decimal(str(value)).quantize(MONEY)


def quantity(value) -> Decimal:
    return Decimal(str(value)).quantize(QUANTITY)
