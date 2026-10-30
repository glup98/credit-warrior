import contextlib
from collections.abc import Generator
from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session


@contextlib.contextmanager
def capture_queries(engine: Engine) -> Generator[list[str], None, None]:
    """Capture all SQL statements executed on the session's real engine."""
    executed: list[str] = []

    def _listener(conn, cursor, statement, parameters, context, executemany) -> None:  # type: ignore[no-untyped-def]
        stmt_clean = statement.strip().upper()
        if not stmt_clean.startswith(("BEGIN", "COMMIT", "ROLLBACK")):
            executed.append(statement)

    event.listen(engine, "before_cursor_execute", _listener)
    try:
        yield executed
    finally:
        event.remove(engine, "before_cursor_execute", _listener)


def _create_card(
    client: TestClient,
    *,
    name: str = "Visa Santander",
    currency: str = "CLP",
    closing_day: int = 25,
    due_day: int = 10,
    default_monthly_fee: str | None = None,
) -> dict[str, object]:
    payload: dict[str, object] = {
        "name": name,
        "last_four_digits": "1234",
        "currency": currency,
        "closing_day": closing_day,
        "due_day": due_day,
    }
    if default_monthly_fee is not None:
        payload["default_monthly_fee"] = default_monthly_fee
    response = client.post("/api/v1/cards", json=payload)
    assert response.status_code == 201
    return response.json()


def _create_person(client: TestClient, name: str) -> dict[str, object]:
    response = client.post("/api/v1/persons", json={"name": name})
    assert response.status_code == 201
    return response.json()


def _create_expense(
    client: TestClient,
    card_id: str,
    person_id: str,
    *,
    total_amount: str = "300000",
    purchase_date: str = "2026-10-16",
    installments_count: int = 3,
    description: str = "MercadoLibre order",
) -> dict[str, object]:
    response = client.post(
        "/api/v1/expenses",
        json={
            "card_id": card_id,
            "description": description,
            "total_amount": total_amount,
            "purchase_date": purchase_date,
            "installments_count": installments_count,
            "splits": [{"person_id": person_id, "split_type": "EQUAL"}],
        },
    )
    assert response.status_code == 201
    return response.json()


def _create_refund(
    client: TestClient,
    card_id: str,
    *,
    amount: str,
    refund_date: str,
    destination: str,
    expense_id: str | None = None,
) -> dict[str, object]:
    payload: dict[str, object] = {
        "card_id": card_id,
        "amount": amount,
        "refund_date": refund_date,
        "destination": destination,
    }
    if expense_id is not None:
        payload["expense_id"] = expense_id
    response = client.post("/api/v1/refunds", json=payload)
    assert response.status_code == 201
    return response.json()


def _projection(
    client: TestClient,
    start_period: str,
    months: int,
) -> list[dict[str, object]]:
    response = client.get(
        f"/api/v1/dashboard/projection?start_period={start_period}&months={months}"
    )
    assert response.status_code == 200
    periods = response.json()["periods"]
    assert len(periods) == months
    return periods


def _card(summary: dict[str, object], card_id: str) -> dict[str, object]:
    cards = summary["by_card"]
    assert isinstance(cards, list)
    return next(card for card in cards if card["card_id"] == card_id)


def _amount(value: object) -> Decimal:
    return Decimal(str(value))


def test_projection_carries_card_credit_across_months_rf12(client: TestClient) -> None:
    card = _create_card(client)
    person = _create_person(client, "Anyi")
    expense = _create_expense(client, str(card["id"]), str(person["id"]))
    _create_refund(
        client,
        str(card["id"]),
        expense_id=str(expense["id"]),
        amount="300000",
        refund_date="2026-10-20",
        destination="CARD",
    )

    periods = _projection(client, "2026-11", 4)

    november = _card(periods[0], str(card["id"]))
    assert _amount(november["card_refunds_generated"]) == Decimal("-300000")
    assert _amount(november["card_refunds_applied"]) == Decimal("-100000")
    assert _amount(november["credit_balance_carried"]) == Decimal("200000")
    assert _amount(november["total_due"]) == Decimal("0")

    december = _card(periods[1], str(card["id"]))
    assert _amount(december["card_refunds_generated"]) == Decimal("0")
    assert _amount(december["card_refunds_applied"]) == Decimal("-100000")
    assert _amount(december["credit_balance_carried"]) == Decimal("100000")
    assert _amount(december["total_due"]) == Decimal("0")

    january = _card(periods[2], str(card["id"]))
    assert _amount(january["credit_balance_carried"]) == Decimal("0")
    assert _amount(january["total_due"]) == Decimal("0")

    assert periods[3]["by_card"] == []

    refund_items = [
        item for period in periods for item in period["refund_items"]
    ]
    assert len(refund_items) == 1
    assert _amount(refund_items[0]["amount"]) == Decimal("-300000")


def test_projection_includes_balance_before_start_period_rf12(client: TestClient) -> None:
    card = _create_card(client)
    person = _create_person(client, "Anyi")
    expense = _create_expense(client, str(card["id"]), str(person["id"]))
    _create_refund(
        client,
        str(card["id"]),
        expense_id=str(expense["id"]),
        amount="300000",
        refund_date="2026-10-20",
        destination="CARD",
    )

    periods = _projection(client, "2026-12", 2)

    december = _card(periods[0], str(card["id"]))
    assert _amount(december["card_refunds_generated"]) == Decimal("0")
    assert _amount(december["card_refunds_applied"]) == Decimal("-100000")
    assert _amount(december["credit_balance_carried"]) == Decimal("100000")
    assert _amount(december["total_due"]) == Decimal("0")

    january = _card(periods[1], str(card["id"]))
    assert _amount(january["card_refunds_applied"]) == Decimal("-100000")
    assert _amount(january["credit_balance_carried"]) == Decimal("0")


def test_projection_carries_external_balance_between_periods_rf12(
    client: TestClient,
) -> None:
    card = _create_card(client)
    person = _create_person(client, "Anyi")
    expense = _create_expense(client, str(card["id"]), str(person["id"]))
    _create_refund(
        client,
        str(card["id"]),
        expense_id=str(expense["id"]),
        amount="300000",
        refund_date="2026-10-20",
        destination="EXTERNAL",
    )

    periods = _projection(client, "2026-11", 3)

    expected_unapplied = ["200000", "100000", "0"]
    for period, expected in zip(periods, expected_unapplied, strict=True):
        card_summary = _card(period, str(card["id"]))
        assert _amount(card_summary["external_refunds_applied"]) == Decimal("-100000")
        assert _amount(card_summary["unapplied_refund_balance"]) == Decimal(expected)
        assert _amount(card_summary["out_of_pocket"]) == Decimal("0")

    after_start = _projection(client, "2026-12", 2)
    december = _card(after_start[0], str(card["id"]))
    assert _amount(december["unapplied_refund_balance"]) == Decimal("100000")
    january = _card(after_start[1], str(card["id"]))
    assert _amount(january["unapplied_refund_balance"]) == Decimal("0")


def test_projection_does_not_double_count_refunds_rf12(client: TestClient) -> None:
    card = _create_card(client)
    person = _create_person(client, "Anyi")
    expense = _create_expense(client, str(card["id"]), str(person["id"]))
    card_refund = _create_refund(
        client,
        str(card["id"]),
        expense_id=str(expense["id"]),
        amount="300000",
        refund_date="2026-10-20",
        destination="CARD",
    )
    external_refund = _create_refund(
        client,
        str(card["id"]),
        amount="1000",
        refund_date="2026-11-05",
        destination="EXTERNAL",
    )

    periods = _projection(client, "2026-11", 4)

    applied_total = sum(
        (
            _amount(_card(period, str(card["id"]))["card_refunds_applied"])
            for period in periods
            if period["by_card"]
        ),
        Decimal("0"),
    )
    generated_total = sum(
        (
            _amount(_card(period, str(card["id"]))["card_refunds_generated"])
            for period in periods
            if period["by_card"]
        ),
        Decimal("0"),
    )
    assert applied_total == Decimal("-300000")
    assert generated_total == Decimal("-300000")

    refund_items = [
        item for period in periods for item in period["refund_items"]
    ]
    assert len(refund_items) == 2
    assert {item["refund_id"] for item in refund_items} == {
        card_refund["id"],
        external_refund["id"],
    }


def test_dashboard_query_count_stays_constant_with_refunds_rf12(
    client: TestClient,
    db_session: Session,
) -> None:
    card = _create_card(client, default_monthly_fee="3500")
    person = _create_person(client, "Anyi")
    expense = _create_expense(client, str(card["id"]), str(person["id"]))
    _create_refund(
        client,
        str(card["id"]),
        expense_id=str(expense["id"]),
        amount="300000",
        refund_date="2026-10-20",
        destination="CARD",
    )
    _create_refund(
        client,
        str(card["id"]),
        amount="1000",
        refund_date="2026-10-21",
        destination="EXTERNAL",
    )
    client.put(f"/api/v1/cards/{card['id']}/fees/2026-10", json={"fee": "3500"})
    client.put(f"/api/v1/cards/{card['id']}/fees/2026-11", json={"fee": "3500"})

    engine = db_session.get_bind()
    assert isinstance(engine, Engine)

    query_counts: dict[int, int] = {}
    for months in (1, 6, 12):
        with capture_queries(engine) as queries:
            response = client.get(
                f"/api/v1/dashboard/projection?start_period=2026-11&months={months}"
            )
            assert response.status_code == 200
            assert len(response.json()["periods"]) == months
            query_counts[months] = len(queries)

    for months, count in query_counts.items():
        assert count <= 6, f"months={months} executed {count} queries (expected <= 6)"
    assert query_counts[1] == query_counts[6] == query_counts[12]

    with capture_queries(engine) as summary_queries:
        response = client.get("/api/v1/dashboard/summary?period=2026-11")
        assert response.status_code == 200

    assert len(summary_queries) <= 6
