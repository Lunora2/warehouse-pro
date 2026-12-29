from decimal import Decimal

from tests.helpers import add_item, create_order, create_part, create_work, pay, set_status


def as_decimal(value) -> Decimal:
    return Decimal(str(value))


def test_revenue_report_by_method_and_daily(client, admin_headers):
    work = create_work(client, admin_headers, price="1000")

    cash_order = create_order(client, admin_headers, customer="Наличный")
    cash_order = add_item(client, admin_headers, cash_order["id"], {"kind": "work", "work_id": work["id"], "qty": "1"})
    assert set_status(client, admin_headers, cash_order["id"], "confirmed").status_code == 200
    assert set_status(client, admin_headers, cash_order["id"], "in_progress").status_code == 200
    assert set_status(client, admin_headers, cash_order["id"], "ready").status_code == 200
    assert pay(client, admin_headers, cash_order["id"], "1000", method="cash").status_code == 200

    part = create_part(client, admin_headers, sku="CARD-1", stock="10", sale="2000")
    card_order = create_order(client, admin_headers, customer="Карточный")
    card_order = add_item(client, admin_headers, card_order["id"], {"kind": "part", "part_id": part["id"], "qty": "1"})
    assert set_status(client, admin_headers, card_order["id"], "confirmed").status_code == 200
    assert set_status(client, admin_headers, card_order["id"], "in_progress").status_code == 200
    assert set_status(client, admin_headers, card_order["id"], "ready").status_code == 200
    assert pay(client, admin_headers, card_order["id"], "2000", method="card").status_code == 200

    partial = create_order(client, admin_headers, customer="Частичный")
    partial = add_item(client, admin_headers, partial["id"], {"kind": "work", "work_id": work["id"], "qty": "1"})
    assert set_status(client, admin_headers, partial["id"], "confirmed").status_code == 200
    assert pay(client, admin_headers, partial["id"], "500", method="cash").status_code == 200

    response = client.get("/api/v1/reports/revenue?days=14", headers=admin_headers)
    assert response.status_code == 200, response.text
    report = response.json()

    assert as_decimal(report["total_revenue"]) == Decimal("3500")
    assert as_decimal(report["by_method"]["cash"]) == Decimal("1500")
    assert as_decimal(report["by_method"]["card"]) == Decimal("2000")
    assert as_decimal(report["by_method"]["transfer"]) == Decimal("0")
    assert report["payments_count"] == 3
    assert report["paid_orders_count"] == 2
    assert as_decimal(report["average_payment"]) == Decimal("1166.67")
    assert as_decimal(report["outstanding"]) == Decimal("500")

    daily_total = sum(as_decimal(day["total"]) for day in report["daily"])
    assert daily_total == Decimal("3500")
    assert as_decimal(report["daily"][-1]["cash"]) == Decimal("1500")
    assert as_decimal(report["daily"][-1]["card"]) == Decimal("2000")


def test_unsupported_payment_method(client, admin_headers):
    work = create_work(client, admin_headers, price="1000")
    order = create_order(client, admin_headers)
    order = add_item(client, admin_headers, order["id"], {"kind": "work", "work_id": work["id"], "qty": "1"})
    assert set_status(client, admin_headers, order["id"], "confirmed").status_code == 200

    response = pay(client, admin_headers, order["id"], "1000", method="crypto")
    assert response.status_code == 422
