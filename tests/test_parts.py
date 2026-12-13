from decimal import Decimal

from tests.helpers import create_order, create_part, create_user, login, set_status


def as_decimal(value) -> Decimal:
    return Decimal(str(value))


def test_create_receipt_adjust(client, admin_headers):
    part = create_part(client, admin_headers, stock="10")
    assert as_decimal(part["stock_qty"]) == Decimal("10")
    assert as_decimal(part["reserved_qty"]) == Decimal("0")
    assert as_decimal(part["available"]) == Decimal("10")

    response = client.post(
        f"/api/v1/parts/{part['id']}/receipt",
        headers=admin_headers,
        json={"qty": "5", "unit_cost": "500", "comment": "поставка"},
    )
    assert response.status_code == 200
    assert as_decimal(response.json()["stock_qty"]) == Decimal("15")

    response = client.post(
        f"/api/v1/parts/{part['id']}/adjust",
        headers=admin_headers,
        json={"qty": "7", "comment": "инвентаризация"},
    )
    assert response.status_code == 200
    assert as_decimal(response.json()["stock_qty"]) == Decimal("7")


def test_duplicate_sku(client, admin_headers):
    create_part(client, admin_headers, sku="P-1")
    response = client.post(
        "/api/v1/parts",
        headers=admin_headers,
        json={"sku": "P-1", "name": "Другая деталь"},
    )
    assert response.status_code == 409
    assert response.json()["code"] == "sku_exists"


def test_adjust_below_reserved(client, admin_headers):
    part = create_part(client, admin_headers, stock="10")
    order = create_order(client, admin_headers)
    response = client.post(
        f"/api/v1/orders/{order['id']}/items",
        headers=admin_headers,
        json={"kind": "part", "part_id": part["id"], "qty": "6"},
    )
    assert response.status_code == 200
    assert set_status(client, admin_headers, order["id"], "confirmed").status_code == 200

    response = client.post(
        f"/api/v1/parts/{part['id']}/adjust",
        headers=admin_headers,
        json={"qty": "5", "comment": "попытка"},
    )
    assert response.status_code == 409
    assert response.json()["code"] == "reserved_conflict"


def test_low_stock(client, admin_headers):
    create_part(client, admin_headers, sku="P-1", stock="2", min_qty="5")
    create_part(client, admin_headers, sku="P-2", stock="10", min_qty="5")
    response = client.get("/api/v1/parts/low-stock", headers=admin_headers)
    assert response.status_code == 200
    assert [item["sku"] for item in response.json()] == ["P-1"]


def test_parts_pagination_and_search(client, admin_headers):
    for index in range(3):
        create_part(client, admin_headers, sku=f"P-{index}", stock="1")
    response = client.get("/api/v1/parts?limit=2&offset=0", headers=admin_headers)
    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 3
    assert len(body["items"]) == 2

    response = client.get("/api/v1/parts?query=P-2", headers=admin_headers)
    assert response.status_code == 200
    assert len(response.json()["items"]) == 1
    assert response.json()["items"][0]["sku"] == "P-2"


def test_warehouse_can_receive_but_not_create(client, admin_headers):
    create_user(client, admin_headers, "store@test.local", "warehouse")
    store_headers = login(client, "store@test.local")
    part = create_part(client, admin_headers, stock="1")

    response = client.post(
        f"/api/v1/parts/{part['id']}/receipt",
        headers=store_headers,
        json={"qty": "2"},
    )
    assert response.status_code == 200

    response = client.post(
        "/api/v1/parts",
        headers=store_headers,
        json={"sku": "P-X", "name": "Нельзя"},
    )
    assert response.status_code == 403
