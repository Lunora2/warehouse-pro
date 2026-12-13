from decimal import Decimal

from tests.helpers import (
    add_item,
    create_order,
    create_part,
    create_user,
    create_work,
    login,
    pay,
    set_status,
)


def as_decimal(value) -> Decimal:
    return Decimal(str(value))


def test_full_order_flow(client, admin_headers):
    part = create_part(client, admin_headers, stock="10", sale="1000", purchase="500")
    work = create_work(client, admin_headers, price="500")
    order = create_order(client, admin_headers)

    order = add_item(client, admin_headers, order["id"], {"kind": "part", "part_id": part["id"], "qty": "2"})
    order = add_item(client, admin_headers, order["id"], {"kind": "work", "work_id": work["id"], "qty": "1"})
    assert as_decimal(order["total_parts"]) == Decimal("2000")
    assert as_decimal(order["total_works"]) == Decimal("500")
    assert as_decimal(order["total"]) == Decimal("2500")

    assert set_status(client, admin_headers, order["id"], "confirmed").status_code == 200
    part_after = client.get(f"/api/v1/parts/{part['id']}", headers=admin_headers).json()
    assert as_decimal(part_after["stock_qty"]) == Decimal("10")
    assert as_decimal(part_after["reserved_qty"]) == Decimal("2")
    assert as_decimal(part_after["available"]) == Decimal("8")

    assert set_status(client, admin_headers, order["id"], "in_progress").status_code == 200
    assert set_status(client, admin_headers, order["id"], "ready").status_code == 200
    part_after = client.get(f"/api/v1/parts/{part['id']}", headers=admin_headers).json()
    assert as_decimal(part_after["stock_qty"]) == Decimal("8")
    assert as_decimal(part_after["reserved_qty"]) == Decimal("0")

    order = pay(client, admin_headers, order["id"], "1000").json()
    assert as_decimal(order["paid"]) == Decimal("1000")
    assert as_decimal(order["balance"]) == Decimal("1500")
    assert order["status"] == "ready"

    order = pay(client, admin_headers, order["id"], "1500").json()
    assert as_decimal(order["paid"]) == Decimal("2500")
    assert as_decimal(order["balance"]) == Decimal("0")
    assert order["status"] == "paid"

    history = [row["to_status"] for row in order["status_history"]]
    assert history == ["confirmed", "in_progress", "ready", "paid"]

    response = set_status(client, admin_headers, order["id"], "cancelled")
    assert response.status_code == 409
    assert response.json()["code"] == "paid_order"


def test_cancel_releases_reservation(client, admin_headers):
    part = create_part(client, admin_headers, stock="10")
    order = create_order(client, admin_headers)
    order = add_item(client, admin_headers, order["id"], {"kind": "part", "part_id": part["id"], "qty": "3"})
    assert set_status(client, admin_headers, order["id"], "confirmed").status_code == 200
    reserved = client.get(f"/api/v1/parts/{part['id']}", headers=admin_headers).json()["reserved_qty"]
    assert as_decimal(reserved) == Decimal("3")

    response = set_status(client, admin_headers, order["id"], "cancelled", "клиент отказался")
    assert response.status_code == 200
    assert response.json()["status"] == "cancelled"
    part_after = client.get(f"/api/v1/parts/{part['id']}", headers=admin_headers).json()
    assert as_decimal(part_after["stock_qty"]) == Decimal("10")
    assert as_decimal(part_after["reserved_qty"]) == Decimal("0")


def test_insufficient_available_stock(client, admin_headers):
    part = create_part(client, admin_headers, stock="5")
    first = create_order(client, admin_headers)
    first = add_item(client, admin_headers, first["id"], {"kind": "part", "part_id": part["id"], "qty": "4"})
    assert set_status(client, admin_headers, first["id"], "confirmed").status_code == 200

    second = create_order(client, admin_headers)
    second = add_item(client, admin_headers, second["id"], {"kind": "part", "part_id": part["id"], "qty": "2"})
    response = set_status(client, admin_headers, second["id"], "confirmed")
    assert response.status_code == 409
    assert response.json()["code"] == "insufficient_stock"

    part_after = client.get(f"/api/v1/parts/{part['id']}", headers=admin_headers).json()
    assert as_decimal(part_after["reserved_qty"]) == Decimal("4")


def test_overpayment_rejected(client, admin_headers):
    part = create_part(client, admin_headers, stock="10", sale="1000")
    order = create_order(client, admin_headers)
    order = add_item(client, admin_headers, order["id"], {"kind": "part", "part_id": part["id"], "qty": "1"})
    assert set_status(client, admin_headers, order["id"], "confirmed").status_code == 200

    response = pay(client, admin_headers, order["id"], "1500")
    assert response.status_code == 400
    assert response.json()["code"] == "overpayment"


def test_payment_idempotency(client, admin_headers):
    part = create_part(client, admin_headers, stock="10", sale="1000")
    order = create_order(client, admin_headers)
    order = add_item(client, admin_headers, order["id"], {"kind": "part", "part_id": part["id"], "qty": "1"})
    assert set_status(client, admin_headers, order["id"], "confirmed").status_code == 200
    assert set_status(client, admin_headers, order["id"], "in_progress").status_code == 200
    assert set_status(client, admin_headers, order["id"], "ready").status_code == 200

    first = pay(client, admin_headers, order["id"], "500", key="pay-1")
    second = pay(client, admin_headers, order["id"], "500", key="pay-1")
    assert first.status_code == 200 and second.status_code == 200
    assert as_decimal(second.json()["paid"]) == Decimal("500")

    third = pay(client, admin_headers, order["id"], "500", key="pay-2")
    assert third.status_code == 200
    assert as_decimal(third.json()["paid"]) == Decimal("1000")
    assert third.json()["status"] == "paid"


def test_add_items_after_confirm_and_lock_remove(client, admin_headers):
    part = create_part(client, admin_headers, stock="10")
    work = create_work(client, admin_headers, price="500")
    order = create_order(client, admin_headers)
    order = add_item(client, admin_headers, order["id"], {"kind": "part", "part_id": part["id"], "qty": "1"})
    assert set_status(client, admin_headers, order["id"], "confirmed").status_code == 200

    response = client.post(
        f"/api/v1/orders/{order['id']}/items",
        headers=admin_headers,
        json={"kind": "part", "part_id": part["id"], "qty": "2"},
    )
    assert response.status_code == 200, response.text
    order = response.json()
    assert len(order["items"]) == 2
    part_after = client.get(f"/api/v1/parts/{part['id']}", headers=admin_headers).json()
    assert as_decimal(part_after["reserved_qty"]) == Decimal("3")

    response = client.post(
        f"/api/v1/orders/{order['id']}/items",
        headers=admin_headers,
        json={"kind": "work", "work_id": work["id"], "qty": "1"},
    )
    assert response.status_code == 200, response.text
    order = response.json()
    assert len(order["items"]) == 3
    assert as_decimal(order["total_works"]) == Decimal("500")

    item_id = order["items"][0]["id"]
    response = client.delete(f"/api/v1/orders/{order['id']}/items/{item_id}", headers=admin_headers)
    assert response.status_code == 409
    assert response.json()["code"] == "items_locked"


def test_add_part_after_confirm_checks_available(client, admin_headers):
    part = create_part(client, admin_headers, stock="3")
    order = create_order(client, admin_headers)
    order = add_item(client, admin_headers, order["id"], {"kind": "part", "part_id": part["id"], "qty": "2"})
    assert set_status(client, admin_headers, order["id"], "confirmed").status_code == 200

    response = client.post(
        f"/api/v1/orders/{order['id']}/items",
        headers=admin_headers,
        json={"kind": "part", "part_id": part["id"], "qty": "2"},
    )
    assert response.status_code == 409
    assert response.json()["code"] == "insufficient_stock"

    part_after = client.get(f"/api/v1/parts/{part['id']}", headers=admin_headers).json()
    assert as_decimal(part_after["reserved_qty"]) == Decimal("2")


def test_add_work_after_ready_but_not_part(client, admin_headers):
    part = create_part(client, admin_headers, stock="10")
    work = create_work(client, admin_headers, price="700")
    order = create_order(client, admin_headers)
    order = add_item(client, admin_headers, order["id"], {"kind": "part", "part_id": part["id"], "qty": "1"})
    assert set_status(client, admin_headers, order["id"], "confirmed").status_code == 200
    assert set_status(client, admin_headers, order["id"], "in_progress").status_code == 200
    assert set_status(client, admin_headers, order["id"], "ready").status_code == 200

    response = client.post(
        f"/api/v1/orders/{order['id']}/items",
        headers=admin_headers,
        json={"kind": "part", "part_id": part["id"], "qty": "1"},
    )
    assert response.status_code == 409
    assert response.json()["code"] == "items_locked"

    response = client.post(
        f"/api/v1/orders/{order['id']}/items",
        headers=admin_headers,
        json={"kind": "work", "work_id": work["id"], "qty": "1"},
    )
    assert response.status_code == 200, response.text
    order = response.json()
    assert order["status"] == "ready"
    assert as_decimal(order["total_works"]) == Decimal("700")


def test_empty_order_and_invalid_transition(client, admin_headers):
    order = create_order(client, admin_headers)
    response = set_status(client, admin_headers, order["id"], "confirmed")
    assert response.status_code == 400
    assert response.json()["code"] == "empty_order"

    response = set_status(client, admin_headers, order["id"], "paid")
    assert response.status_code == 409
    assert response.json()["code"] == "invalid_transition"


def test_remove_item_in_draft(client, admin_headers):
    part = create_part(client, admin_headers, stock="10")
    order = create_order(client, admin_headers)
    order = add_item(client, admin_headers, order["id"], {"kind": "part", "part_id": part["id"], "qty": "1"})
    item_id = order["items"][0]["id"]
    response = client.delete(f"/api/v1/orders/{order['id']}/items/{item_id}", headers=admin_headers)
    assert response.status_code == 200
    assert response.json()["items"] == []
    assert as_decimal(response.json()["total"]) == Decimal("0")


def test_orders_pagination(client, admin_headers):
    for index in range(3):
        create_order(client, admin_headers, customer=f"Клиент {index}")
    response = client.get("/api/v1/orders?limit=2&offset=0", headers=admin_headers)
    assert response.status_code == 200
    assert response.json()["total"] == 3
    assert len(response.json()["items"]) == 2


def test_cashier_can_pay_but_manager_cannot(client, admin_headers):
    create_user(client, admin_headers, "manager@test.local", "manager")
    create_user(client, admin_headers, "cashier@test.local", "cashier")
    manager_headers = login(client, "manager@test.local")
    cashier_headers = login(client, "cashier@test.local")

    part = create_part(client, admin_headers, stock="10", sale="1000")
    order = create_order(client, admin_headers)
    order = add_item(client, admin_headers, order["id"], {"kind": "part", "part_id": part["id"], "qty": "1"})
    assert set_status(client, admin_headers, order["id"], "confirmed").status_code == 200

    response = pay(client, manager_headers, order["id"], "500")
    assert response.status_code == 403

    response = pay(client, cashier_headers, order["id"], "500")
    assert response.status_code == 200
