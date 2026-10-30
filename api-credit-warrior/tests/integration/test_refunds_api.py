import uuid
from decimal import Decimal

from fastapi.testclient import TestClient


def _seed_card(
    client: TestClient,
    *,
    name: str = "Visa Santander",
    currency: str = "CLP",
) -> dict[str, object]:
    response = client.post(
        "/api/v1/cards",
        json={
            "name": name,
            "last_four_digits": "1234",
            "currency": currency,
            "closing_day": 25,
            "due_day": 10,
        },
    )
    assert response.status_code == 201
    return response.json()


def _seed_expense(
    client: TestClient,
    card_id: str,
    *,
    total_amount: str = "40000",
    purchase_date: str = "2026-10-20",
) -> dict[str, object]:
    person = client.post("/api/v1/persons", json={"name": "Anyi"}).json()
    response = client.post(
        "/api/v1/expenses",
        json={
            "card_id": card_id,
            "description": "MercadoLibre order",
            "total_amount": total_amount,
            "purchase_date": purchase_date,
            "installments_count": 3,
            "splits": [{"person_id": person["id"], "split_type": "EQUAL"}],
        },
    )
    assert response.status_code == 201
    return response.json()


def _refund_payload(
    card_id: str,
    *,
    expense_id: str | None = None,
    amount: str = "10000",
    refund_date: str = "2026-11-05",
    destination: str = "EXTERNAL",
    notes: str | None = "Product did not arrive",
) -> dict[str, object]:
    payload: dict[str, object] = {
        "card_id": card_id,
        "amount": amount,
        "refund_date": refund_date,
        "destination": destination,
        "notes": notes,
    }
    if expense_id is not None:
        payload["expense_id"] = expense_id
    return payload


def test_create_get_and_list_refunds_rf01_rf02(client: TestClient) -> None:
    card = _seed_card(client)
    expense = _seed_expense(client, str(card["id"]))

    create_resp = client.post(
        "/api/v1/refunds",
        json=_refund_payload(str(card["id"]), expense_id=str(expense["id"])),
    )
    assert create_resp.status_code == 201
    refund = create_resp.json()
    assert refund["card_id"] == card["id"]
    assert refund["expense_id"] == expense["id"]
    assert Decimal(refund["amount"]) == Decimal("10000")
    assert refund["refund_date"] == "2026-11-05"
    assert refund["destination"] == "EXTERNAL"
    assert refund["notes"] == "Product did not arrive"
    assert refund["id"]
    assert refund["created_at"]
    assert refund["updated_at"]

    detail_resp = client.get(f"/api/v1/refunds/{refund['id']}")
    assert detail_resp.status_code == 200
    assert detail_resp.json()["id"] == refund["id"]

    assert len(client.get("/api/v1/refunds").json()) == 1
    filtered = client.get(f"/api/v1/refunds?card_id={card['id']}").json()
    assert [item["id"] for item in filtered] == [refund["id"]]
    filtered_by_expense = client.get(
        f"/api/v1/refunds?expense_id={expense['id']}"
    ).json()
    assert [item["id"] for item in filtered_by_expense] == [refund["id"]]
    filtered_by_destination = client.get("/api/v1/refunds?destination=EXTERNAL").json()
    assert [item["id"] for item in filtered_by_destination] == [refund["id"]]
    assert client.get("/api/v1/refunds?destination=CARD").json() == []
    filtered_by_date = client.get(
        "/api/v1/refunds?date_from=2026-11-01&date_to=2026-11-30"
    ).json()
    assert [item["id"] for item in filtered_by_date] == [refund["id"]]
    assert client.get("/api/v1/refunds?date_from=2026-12-01").json() == []


def test_list_refunds_orders_by_refund_date_desc_rf02(client: TestClient) -> None:
    card = _seed_card(client)
    first = client.post(
        "/api/v1/refunds",
        json=_refund_payload(str(card["id"]), refund_date="2026-10-01"),
    ).json()
    second = client.post(
        "/api/v1/refunds",
        json=_refund_payload(str(card["id"]), refund_date="2026-12-01"),
    ).json()
    third = client.post(
        "/api/v1/refunds",
        json=_refund_payload(str(card["id"]), refund_date="2026-11-01"),
    ).json()

    ids = [item["id"] for item in client.get("/api/v1/refunds").json()]

    assert ids == [second["id"], third["id"], first["id"]]


def test_patch_and_delete_refund_rf03_rf04(client: TestClient) -> None:
    card = _seed_card(client)
    refund = client.post(
        "/api/v1/refunds",
        json=_refund_payload(str(card["id"])),
    ).json()

    patch_resp = client.patch(
        f"/api/v1/refunds/{refund['id']}",
        json={"amount": "7500", "notes": "Partial refund"},
    )
    assert patch_resp.status_code == 200
    updated = patch_resp.json()
    assert Decimal(updated["amount"]) == Decimal("7500")
    assert updated["notes"] == "Partial refund"
    assert updated["destination"] == "EXTERNAL"

    delete_resp = client.delete(f"/api/v1/refunds/{refund['id']}")
    assert delete_resp.status_code == 204
    assert client.get(f"/api/v1/refunds/{refund['id']}").status_code == 404


def test_patch_can_clear_expense_link_rf03(client: TestClient) -> None:
    card = _seed_card(client)
    expense = _seed_expense(client, str(card["id"]))
    refund = client.post(
        "/api/v1/refunds",
        json=_refund_payload(str(card["id"]), expense_id=str(expense["id"])),
    ).json()

    patch_resp = client.patch(
        f"/api/v1/refunds/{refund['id']}",
        json={"expense_id": None},
    )

    assert patch_resp.status_code == 200
    assert patch_resp.json()["expense_id"] is None


def test_refund_not_found_returns_404_rf02_rf03_rf04(client: TestClient) -> None:
    unknown_id = uuid.uuid4()

    assert client.get(f"/api/v1/refunds/{unknown_id}").status_code == 404
    assert (
        client.patch(
            f"/api/v1/refunds/{unknown_id}",
            json={"amount": "1000"},
        ).status_code
        == 404
    )
    assert client.delete(f"/api/v1/refunds/{unknown_id}").status_code == 404


def test_unknown_card_and_expense_return_404_rf05(client: TestClient) -> None:
    card = _seed_card(client)

    missing_card = client.post(
        "/api/v1/refunds",
        json=_refund_payload(str(uuid.uuid4())),
    )
    assert missing_card.status_code == 404

    missing_expense = client.post(
        "/api/v1/refunds",
        json=_refund_payload(str(card["id"]), expense_id=str(uuid.uuid4())),
    )
    assert missing_expense.status_code == 404


def test_expense_from_another_card_returns_422_rf05(client: TestClient) -> None:
    first_card = _seed_card(client, name="Visa")
    second_card = _seed_card(client, name="Mastercard")
    expense = _seed_expense(client, str(first_card["id"]))

    response = client.post(
        "/api/v1/refunds",
        json=_refund_payload(str(second_card["id"]), expense_id=str(expense["id"])),
    )

    assert response.status_code == 422


def test_refund_date_before_purchase_returns_422_rf05(client: TestClient) -> None:
    card = _seed_card(client)
    expense = _seed_expense(client, str(card["id"]), purchase_date="2026-10-20")

    response = client.post(
        "/api/v1/refunds",
        json=_refund_payload(
            str(card["id"]),
            expense_id=str(expense["id"]),
            refund_date="2026-10-19",
        ),
    )

    assert response.status_code == 422


def test_sum_exceeding_expense_total_returns_422_rf05(client: TestClient) -> None:
    card = _seed_card(client)
    expense = _seed_expense(client, str(card["id"]), total_amount="40000")
    first_resp = client.post(
        "/api/v1/refunds",
        json=_refund_payload(
            str(card["id"]),
            expense_id=str(expense["id"]),
            amount="35000",
        ),
    )
    assert first_resp.status_code == 201

    response = client.post(
        "/api/v1/refunds",
        json=_refund_payload(
            str(card["id"]),
            expense_id=str(expense["id"]),
            amount="10000",
        ),
    )

    assert response.status_code == 422


def test_payload_validation_returns_422_rf05(client: TestClient) -> None:
    card = _seed_card(client)

    non_positive = client.post(
        "/api/v1/refunds",
        json=_refund_payload(str(card["id"]), amount="0"),
    )
    assert non_positive.status_code == 422

    extra_field = client.post(
        "/api/v1/refunds",
        json={**_refund_payload(str(card["id"])), "unexpected": "value"},
    )
    assert extra_field.status_code == 422

    invalid_destination = client.post(
        "/api/v1/refunds",
        json=_refund_payload(str(card["id"]), destination="BANK_TRANSFER"),
    )
    assert invalid_destination.status_code == 422

    notes_too_long = client.post(
        "/api/v1/refunds",
        json=_refund_payload(str(card["id"]), notes="x" * 2001),
    )
    assert notes_too_long.status_code == 422

    invalid_date = client.post(
        "/api/v1/refunds",
        json=_refund_payload(str(card["id"]), refund_date="2026-13-01"),
    )
    assert invalid_date.status_code == 422

    invalid_card_id = client.post(
        "/api/v1/refunds",
        json={**_refund_payload(str(card["id"])), "card_id": "not-a-uuid"},
    )
    assert invalid_card_id.status_code == 422

    empty_patch = client.patch(
        "/api/v1/refunds/00000000-0000-0000-0000-000000000000",
        json={},
    )
    assert empty_patch.status_code == 422


def test_clp_amount_is_normalized_in_response_rf01(client: TestClient) -> None:
    card = _seed_card(client)

    response = client.post(
        "/api/v1/refunds",
        json=_refund_payload(str(card["id"]), amount="1000.6"),
    )

    assert response.status_code == 201
    assert Decimal(response.json()["amount"]) == Decimal("1001")


def test_patch_card_change_renormalizes_amount_to_new_quantum_rf03(
    client: TestClient,
) -> None:
    usd_card = _seed_card(client, name="USD card", currency="USD")
    clp_card = _seed_card(client, name="CLP card", currency="CLP")
    refund = client.post(
        "/api/v1/refunds",
        json={
            "card_id": str(usd_card["id"]),
            "amount": "10.50",
            "refund_date": "2026-10-22",
            "destination": "CARD",
        },
    ).json()

    patch_resp = client.patch(
        f"/api/v1/refunds/{refund['id']}",
        json={"card_id": str(clp_card["id"])},
    )

    assert patch_resp.status_code == 200
    assert Decimal(patch_resp.json()["amount"]) % Decimal("1") == 0
    stored = client.get(f"/api/v1/refunds/{refund['id']}").json()
    assert Decimal(stored["amount"]) == Decimal("11")
