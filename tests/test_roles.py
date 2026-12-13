from tests.helpers import create_order, create_part, create_user, login


def test_role_matrix(client, admin_headers):
    create_user(client, admin_headers, "manager@test.local", "manager")
    create_user(client, admin_headers, "store@test.local", "warehouse")
    create_user(client, admin_headers, "cashier@test.local", "cashier")

    manager = login(client, "manager@test.local")
    store = login(client, "store@test.local")
    cashier = login(client, "cashier@test.local")

    part = create_part(client, manager, stock="10")

    response = client.post(
        f"/api/v1/parts/{part['id']}/receipt",
        headers=manager,
        json={"qty": "1"},
    )
    assert response.status_code == 403

    response = client.post(
        f"/api/v1/parts/{part['id']}/receipt",
        headers=store,
        json={"qty": "1"},
    )
    assert response.status_code == 200

    order = create_order(client, manager)
    assert order["status"] == "draft"

    response = client.post(
        "/api/v1/orders",
        headers=cashier,
        json={"customer_name": "Нельзя"},
    )
    assert response.status_code == 403

    response = client.get("/api/v1/parts", headers=cashier)
    assert response.status_code == 200
