from httpx import AsyncClient


async def test_health(client: AsyncClient) -> None:
    res = await client.get("/api/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


async def test_request_id_is_echoed(client: AsyncClient) -> None:
    res = await client.get("/api/health", headers={"x-request-id": "abc123"})
    assert res.headers["x-request-id"] == "abc123"
    assert (await client.get("/api/health")).headers["x-request-id"]  # generated when missing


async def test_unknown_route_is_404(client: AsyncClient) -> None:
    res = await client.get("/api/nope")
    assert res.status_code == 404
    assert res.json() == {"detail": "Not Found"}
