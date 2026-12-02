import uuid

from httpx import AsyncClient

from app.core.security import create_access_token

ADA = {"email": "ada@example.com", "name": "Ada", "password": "correct-horse"}


async def test_register_signs_in(client: AsyncClient) -> None:
    res = await client.post("/api/auth/register", json={**ADA, "email": "  Ada@Example.com "})
    assert res.status_code == 201, res.text
    assert res.json()["email"] == "ada@example.com"
    assert "password_hash" not in res.json()
    assert "httponly" in res.headers["set-cookie"].lower()

    res = await client.get("/api/auth/me")
    assert res.status_code == 200
    assert res.json()["name"] == "Ada"


async def test_register_validation_and_duplicates(client: AsyncClient) -> None:
    res = await client.post("/api/auth/register", json={**ADA, "password": "short"})
    assert res.status_code == 422
    assert res.json()["detail"][0]["loc"] == ["body", "password"]

    assert (await client.post("/api/auth/register", json=ADA)).status_code == 201
    res = await client.post("/api/auth/register", json={**ADA, "email": "ADA@example.com"})
    assert res.status_code == 409
    assert res.json()["code"] == "EMAIL_TAKEN"


async def test_login_logout(client: AsyncClient) -> None:
    await client.post("/api/auth/register", json=ADA)
    await client.post("/api/auth/logout")
    assert (await client.get("/api/auth/me")).status_code == 401

    res = await client.post("/api/auth/login", json={"email": ADA["email"], "password": "wrong-horse"})
    assert res.status_code == 401
    assert res.json() == {"detail": "Wrong email or password", "code": "UNAUTHORIZED"}
    res = await client.post("/api/auth/login", json={"email": "nobody@example.com", "password": "wrong-horse"})
    assert res.status_code == 401

    res = await client.post("/api/auth/login", json={"email": ADA["email"], "password": ADA["password"]})
    assert res.status_code == 200
    assert (await client.get("/api/auth/me")).status_code == 200


async def test_bearer_token_works(client: AsyncClient) -> None:
    res = await client.post("/api/auth/register", json=ADA)
    token = create_access_token(uuid.UUID(res.json()["id"]))
    client.cookies.clear()
    res = await client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 200
    res = await client.get("/api/auth/me", headers={"Authorization": "Bearer not-a-token"})
    assert res.status_code == 401


async def test_login_is_rate_limited(client: AsyncClient) -> None:
    wrong = {"email": "nobody@example.com", "password": "wrong-horse"}
    for _ in range(10):
        assert (await client.post("/api/auth/login", json=wrong)).status_code == 401
    res = await client.post("/api/auth/login", json=wrong)
    assert res.status_code == 429
    assert res.json()["code"] == "RATE_LIMITED"
