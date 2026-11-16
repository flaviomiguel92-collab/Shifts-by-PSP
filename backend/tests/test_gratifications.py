"""CRUD de gratificações e isolamento entre utilizadores."""
import pytest

from tests.conftest import auth


# ── Gratifications (valores de remuneração) ──────────────────────────────────

@pytest.mark.asyncio
async def test_create_gratification(http, user_a):
    resp = await http.post(
        "/api/gratifications",
        json={"date": "2026-05-01", "gratification_type": "Serviço Remunerado", "value": 50.0},
        headers=auth(user_a["token"]),
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["date"] == "2026-05-01"
    assert data["gratification_type"] == "Serviço Remunerado"
    assert data["value"] == 50.0
    assert "id" in data


@pytest.mark.asyncio
async def test_get_gratifications(http, user_a):
    await http.post(
        "/api/gratifications",
        json={"date": "2026-05-02", "gratification_type": "Horas Extra", "value": 20.0},
        headers=auth(user_a["token"]),
    )
    resp = await http.get("/api/gratifications", headers=auth(user_a["token"]))
    assert resp.status_code == 200
    items = resp.json()
    assert len(items) >= 1
    assert all(g["user_id"] == user_a["user"]["user_id"] for g in items)


@pytest.mark.asyncio
async def test_get_gratifications_filter_month(http, user_a):
    await http.post(
        "/api/gratifications",
        json={"date": "2026-04-10", "gratification_type": "SR", "value": 10.0},
        headers=auth(user_a["token"]),
    )
    await http.post(
        "/api/gratifications",
        json={"date": "2026-05-10", "gratification_type": "SR", "value": 15.0},
        headers=auth(user_a["token"]),
    )
    resp = await http.get("/api/gratifications?month=2026-04", headers=auth(user_a["token"]))
    assert resp.status_code == 200
    items = resp.json()
    assert all(g["date"].startswith("2026-04") for g in items)


@pytest.mark.asyncio
async def test_update_gratification(http, user_a):
    create = await http.post(
        "/api/gratifications",
        json={"date": "2026-05-03", "gratification_type": "SR", "value": 30.0},
        headers=auth(user_a["token"]),
    )
    grat_id = create.json()["id"]
    resp = await http.put(
        f"/api/gratifications/{grat_id}",
        json={"value": 45.0, "note": "Atualizado"},
        headers=auth(user_a["token"]),
    )
    assert resp.status_code == 200
    assert resp.json()["value"] == 45.0
    assert resp.json()["note"] == "Atualizado"


@pytest.mark.asyncio
async def test_delete_gratification(http, user_a):
    create = await http.post(
        "/api/gratifications",
        json={"date": "2026-05-04", "gratification_type": "SR", "value": 25.0},
        headers=auth(user_a["token"]),
    )
    grat_id = create.json()["id"]
    resp = await http.delete(f"/api/gratifications/{grat_id}", headers=auth(user_a["token"]))
    assert resp.status_code == 200

    listing = await http.get("/api/gratifications", headers=auth(user_a["token"]))
    ids = [g["id"] for g in listing.json()]
    assert grat_id not in ids


@pytest.mark.asyncio
async def test_gratifications_isolated(http, user_a, user_b):
    await http.post(
        "/api/gratifications",
        json={"date": "2026-05-05", "gratification_type": "SR", "value": 99.0},
        headers=auth(user_a["token"]),
    )
    resp_b = await http.get("/api/gratifications", headers=auth(user_b["token"]))
    assert resp_b.status_code == 200
    assert resp_b.json() == []


@pytest.mark.asyncio
async def test_gratification_invalid_date(http, user_a):
    resp = await http.post(
        "/api/gratifications",
        json={"date": "05/01/2026", "gratification_type": "SR", "value": 10.0},
        headers=auth(user_a["token"]),
    )
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_gratification_negative_value_rejected(http, user_a):
    resp = await http.post(
        "/api/gratifications",
        json={"date": "2026-05-06", "gratification_type": "SR", "value": -5.0},
        headers=auth(user_a["token"]),
    )
    assert resp.status_code == 422


# ── Gratified entries (calendário de pessoal gratificado) ────────────────────

@pytest.mark.asyncio
async def test_create_gratified_entry(http, user_a):
    resp = await http.post(
        "/api/gratified-entries",
        json={"date": "2026-05-01", "name": "João Silva", "value": 80.0},
        headers=auth(user_a["token"]),
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["name"] == "João Silva"
    assert data["date"] == "2026-05-01"
    assert "id" in data


@pytest.mark.asyncio
async def test_get_gratified_entries(http, user_a):
    await http.post(
        "/api/gratified-entries",
        json={"date": "2026-05-07", "name": "Maria Costa"},
        headers=auth(user_a["token"]),
    )
    resp = await http.get("/api/gratified-entries", headers=auth(user_a["token"]))
    assert resp.status_code == 200
    entries = resp.json()
    assert len(entries) >= 1
    assert all(e["user_id"] == user_a["user"]["user_id"] for e in entries)


@pytest.mark.asyncio
async def test_gratified_entries_year_includes_all_months_and_isolates_users(http, user_a, user_b):
    headers = auth(user_a["token"])
    for date, value in [("2025-12-31", 900), ("2026-01-01", 10), ("2026-06-15", 20), ("2026-12-31", 30), ("2027-01-01", 800)]:
        created = await http.post(
            "/api/gratified-entries", headers=headers,
            json={"date": date, "name": "Registo de teste", "value": value},
        )
        assert created.status_code == 200
    created_b = await http.post(
        "/api/gratified-entries", headers=auth(user_b["token"]),
        json={"date": "2026-05-01", "name": "Outro utilizador", "value": 700},
    )
    assert created_b.status_code == 200

    response = await http.get("/api/gratified-entries?year=2026", headers=headers)
    assert response.status_code == 200
    entries = response.json()
    assert [entry["date"] for entry in entries] == ["2026-12-31", "2026-06-15", "2026-01-01"]
    assert sum(entry["value"] for entry in entries) == 60
    assert all(entry["user_id"] == user_a["user"]["user_id"] for entry in entries)
    response_b = await http.get("/api/gratified-entries?year=2026", headers=auth(user_b["token"]))
    assert [entry["id"] for entry in response_b.json()] == [created_b.json()["id"]]


@pytest.mark.asyncio
@pytest.mark.parametrize("year", ["2026-01", "26", "202x", "2026.*"])
async def test_gratified_entries_year_rejects_invalid_format(http, user_a, year):
    response = await http.get("/api/gratified-entries", params={"year": year}, headers=auth(user_a["token"]))
    assert response.status_code == 400


@pytest.mark.asyncio
async def test_gratified_entries_month_takes_precedence_over_year(http, user_a):
    headers = auth(user_a["token"])
    for date in ["2026-01-01", "2026-06-15", "2027-06-15"]:
        assert (await http.post(
            "/api/gratified-entries", headers=headers,
            json={"date": date, "name": "Registo de teste", "value": 10},
        )).status_code == 200

    response = await http.get("/api/gratified-entries?month=2026-06&year=2027", headers=headers)
    assert response.status_code == 200
    assert [entry["date"] for entry in response.json()] == ["2026-06-15"]


@pytest.mark.asyncio
async def test_gratified_entries_year_pagination_returns_every_entry_once(http, user_a, mock_db):
    user_id = user_a["user"]["user_id"]
    expected_ids = {f"annual-{index:04d}" for index in range(505)}
    await mock_db.gratified_entries.insert_many([
        {"id": entry_id, "user_id": user_id, "date": "2026-06-15", "name": "Teste", "value": 1}
        for entry_id in sorted(expected_ids)
    ] + [{"id": "outside-year", "user_id": user_id, "date": "2025-12-31", "name": "Teste", "value": 900}])

    pages = []
    for page in [1, 2, 3]:
        response = await http.get(
            "/api/gratified-entries", params={"year": "2026", "per_page": 500, "page": page},
            headers=auth(user_a["token"]),
        )
        assert response.status_code == 200
        pages.append(response.json())
    assert [len(page) for page in pages] == [500, 5, 0]
    combined = [entry for page in pages for entry in page]
    assert len({entry["id"] for entry in combined}) == 505
    assert {entry["id"] for entry in combined} == expected_ids
    assert sum(entry["value"] for entry in combined) == 505


@pytest.mark.asyncio
async def test_delete_gratified_entry(http, user_a):
    create = await http.post(
        "/api/gratified-entries",
        json={"date": "2026-05-08", "name": "Para apagar"},
        headers=auth(user_a["token"]),
    )
    entry_id = create.json()["id"]
    resp = await http.delete(f"/api/gratified-entries/{entry_id}", headers=auth(user_a["token"]))
    assert resp.status_code == 200

    listing = await http.get("/api/gratified-entries", headers=auth(user_a["token"]))
    ids = [e["id"] for e in listing.json()]
    assert entry_id not in ids


@pytest.mark.asyncio
async def test_gratified_entries_isolated(http, user_a, user_b):
    await http.post(
        "/api/gratified-entries",
        json={"date": "2026-05-09", "name": "Só de A"},
        headers=auth(user_a["token"]),
    )
    resp_b = await http.get("/api/gratified-entries", headers=auth(user_b["token"]))
    names = [e["name"] for e in resp_b.json()]
    assert "Só de A" not in names


@pytest.mark.asyncio
async def test_gratified_entries_reset_requires_header_auth(http, user_a):
    """Reset endpoint deve rejeitar autenticação apenas por cookie (CSRF protection)."""
    resp = await http.post(
        "/api/gratified-entries/reset",
        cookies={"session_token": user_a["token"]},
    )
    assert resp.status_code == 403


@pytest.mark.asyncio
async def test_gratified_entry_discount_percent_bounds(http, user_a):
    resp = await http.post(
        "/api/gratified-entries",
        json={"date": "2026-05-10", "name": "Teste", "discount_percent": 150.0},
        headers=auth(user_a["token"]),
    )
    assert resp.status_code == 422
