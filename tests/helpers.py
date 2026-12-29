def bootstrap(client, email="admin@test.local", password="secret123"):
    response = client.post(
        "/api/v1/auth/bootstrap",
        json={"email": email, "password": password, "role": "admin"},
    )
    assert response.status_code == 201, response.text
    return response.json()


def login(client, email="admin@test.local", password="secret123"):
    response = client.post(
        "/api/v1/auth/login",
        data={"username": email, "password": password},
    )
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def create_user(client, admin_headers, email, role, password="secret123"):
    response = client.post(
        "/api/v1/users",
        headers=admin_headers,
        json={"email": email, "password": password, "role": role},
    )
    assert response.status_code == 201, response.text
    return response.json()


def create_part(client, headers, sku="P-1", stock="10", purchase="500", sale="1000", min_qty="0"):
    response = client.post(
        "/api/v1/parts",
        headers=headers,
        json={
            "sku": sku,
            "name": f"Деталь {sku}",
            "unit": "шт",
            "purchase_price": purchase,
            "sale_price": sale,
            "stock_qty": stock,
            "min_qty": min_qty,
            "location": "A-1",
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def create_work(client, headers, name="Замена", price="500"):
    response = client.post(
        "/api/v1/works",
        headers=headers,
        json={"name": name, "price": price},
    )
    assert response.status_code == 201, response.text
    return response.json()


def create_order(client, headers, customer="Иван"):
    response = client.post(
        "/api/v1/orders",
        headers=headers,
        json={"customer_name": customer, "customer_phone": "+7 900 000-00-00"},
    )
    assert response.status_code == 201, response.text
    return response.json()


def add_item(client, headers, order_id, payload):
    response = client.post(f"/api/v1/orders/{order_id}/items", headers=headers, json=payload)
    assert response.status_code == 200, response.text
    return response.json()


def set_status(client, headers, order_id, target, comment=""):
    return client.post(
        f"/api/v1/orders/{order_id}/status",
        headers=headers,
        json={"status": target, "comment": comment},
    )


def pay(client, headers, order_id, amount, key=None, method="card"):
    body = {"amount": amount, "method": method}
    if key:
        body["idempotency_key"] = key
    return client.post(f"/api/v1/orders/{order_id}/payments", headers=headers, json=body)
