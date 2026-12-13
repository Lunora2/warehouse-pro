from tests.helpers import bootstrap, create_user, login


def test_bootstrap_login_and_me(client):
    user = bootstrap(client)
    assert user["role"] == "admin"
    headers = login(client)
    response = client.get("/api/v1/auth/me", headers=headers)
    assert response.status_code == 200
    assert response.json()["email"] == "admin@test.local"


def test_bootstrap_twice_conflicts(client):
    bootstrap(client)
    response = client.post(
        "/api/v1/auth/bootstrap",
        json={"email": "second@test.local", "password": "secret123", "role": "admin"},
    )
    assert response.status_code == 409
    assert response.json()["code"] == "already_bootstrapped"


def test_login_wrong_password(client):
    bootstrap(client)
    response = client.post(
        "/api/v1/auth/login",
        data={"username": "admin@test.local", "password": "wrong"},
    )
    assert response.status_code == 401
    assert response.json()["code"] == "unauthorized"


def test_requires_token(client):
    response = client.get("/api/v1/parts")
    assert response.status_code == 401


def test_admin_creates_user(client, admin_headers):
    user = create_user(client, admin_headers, "manager@test.local", "manager")
    assert user["role"] == "manager"
    headers = login(client, "manager@test.local", "secret123")
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 200
