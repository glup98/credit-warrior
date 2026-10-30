from decimal import Decimal

from fastapi.testclient import TestClient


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
    splits: list[dict[str, object]],
    *,
    total_amount: str = "40000",
    purchase_date: str = "2026-10-20",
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
            "splits": splits,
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
    notes: str | None = None,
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
    response = client.post("/api/v1/refunds", json=payload)
    assert response.status_code == 201
    return response.json()


def _summary(client: TestClient, period: str) -> dict[str, object]:
    response = client.get(f"/api/v1/dashboard/summary?period={period}")
    assert response.status_code == 200
    return response.json()


def _card(summary: dict[str, object], card_id: str) -> dict[str, object]:
    cards = summary["by_card"]
    assert isinstance(cards, list)
    return next(card for card in cards if card["card_id"] == card_id)


def _person(summary: dict[str, object], person_id: str) -> dict[str, object]:
    persons = summary["by_person"]
    assert isinstance(persons, list)
    return next(person for person in persons if person["person_id"] == person_id)


def _amount(value: object) -> Decimal:
    return Decimal(str(value))


def test_card_refund_carries_credit_forward_rf07_rf11(client: TestClient) -> None:
    card = _create_card(client)
    person = _create_person(client, "Anyi")
    expense = _create_expense(
        client,
        str(card["id"]),
        [{"person_id": person["id"], "split_type": "EQUAL"}],
        total_amount="300000",
        purchase_date="2026-10-16",
        installments_count=3,
    )
    _create_refund(
        client,
        str(card["id"]),
        expense_id=str(expense["id"]),
        amount="300000",
        refund_date="2026-10-20",
        destination="CARD",
    )

    november = _summary(client, "2026-11")
    card_summary = _card(november, str(card["id"]))
    assert _amount(card_summary["purchases_total"]) == Decimal("100000")
    assert _amount(card_summary["maintenance_fee"]) == Decimal("0")
    assert _amount(card_summary["card_refunds_generated"]) == Decimal("-300000")
    assert _amount(card_summary["card_refunds_applied"]) == Decimal("-100000")
    assert _amount(card_summary["credit_balance_carried"]) == Decimal("200000")
    assert _amount(card_summary["total_due"]) == Decimal("0")
    assert _amount(card_summary["out_of_pocket"]) == Decimal("0")

    breakdown = card_summary["by_person"][0]
    assert _amount(breakdown["amount_due"]) == Decimal("100000")
    assert _amount(breakdown["card_refund_share"]) == Decimal("-100000")
    assert _amount(breakdown["net_card_due"]) == Decimal("0")
    assert _amount(breakdown["net_out_of_pocket"]) == Decimal("0")

    assert _amount(november["totals_by_currency"]["CLP"]) == Decimal("0")
    assert _amount(_person(november, str(person["id"]))["totals_by_currency"]["CLP"]) == Decimal(
        "0"
    )

    assert len(november["refund_items"]) == 1
    item = november["refund_items"][0]
    assert _amount(item["amount"]) == Decimal("-300000")
    assert item["destination"] == "CARD"
    assert item["description"] == "MercadoLibre order"


def test_external_refund_reduces_out_of_pocket_rf08_rf11(client: TestClient) -> None:
    card = _create_card(client)
    person = _create_person(client, "Anyi")
    expense = _create_expense(
        client,
        str(card["id"]),
        [{"person_id": person["id"], "split_type": "EQUAL"}],
        total_amount="300000",
        purchase_date="2026-10-16",
        installments_count=3,
    )
    _create_refund(
        client,
        str(card["id"]),
        expense_id=str(expense["id"]),
        amount="300000",
        refund_date="2026-10-20",
        destination="EXTERNAL",
    )

    october = _summary(client, "2026-10")
    october_card = _card(october, str(card["id"]))
    assert _amount(october_card["unapplied_refund_balance"]) == Decimal("300000")
    assert len(october["refund_items"]) == 1
    assert october["refund_items"][0]["destination"] == "EXTERNAL"

    november = _summary(client, "2026-11")
    card_summary = _card(november, str(card["id"]))
    assert _amount(card_summary["total_due"]) == Decimal("100000")
    assert _amount(card_summary["external_refunds_applied"]) == Decimal("-100000")
    assert _amount(card_summary["out_of_pocket"]) == Decimal("0")
    assert _amount(card_summary["unapplied_refund_balance"]) == Decimal("200000")
    assert november["refund_items"] == []
    assert _amount(november["totals_by_currency"]["CLP"]) == Decimal("100000")
    assert _amount(november["out_of_pocket_by_currency"]["CLP"]) == Decimal("0")

    breakdown = card_summary["by_person"][0]
    assert _amount(breakdown["amount_due"]) == Decimal("100000")
    assert _amount(breakdown["external_refund_share"]) == Decimal("-100000")
    assert _amount(breakdown["net_out_of_pocket"]) == Decimal("0")

    active = november["active_installments"][0]
    assert _amount(active["installment_amount"]) == Decimal("100000")
    assert _amount(active["external_refund_applied"]) == Decimal("-100000")
    assert _amount(active["net_amount"]) == Decimal("0")

    december = _summary(client, "2026-12")
    december_card = _card(december, str(card["id"]))
    assert _amount(december_card["external_refunds_applied"]) == Decimal("-100000")
    assert _amount(december_card["unapplied_refund_balance"]) == Decimal("100000")

    january = _summary(client, "2027-01")
    january_card = _card(january, str(card["id"]))
    assert _amount(january_card["external_refunds_applied"]) == Decimal("-100000")
    assert _amount(january_card["unapplied_refund_balance"]) == Decimal("0")

    february = _summary(client, "2027-02")
    assert february["by_card"] == []


def test_partial_external_refund_covers_first_installment_rf08_rf11(
    client: TestClient,
) -> None:
    card = _create_card(client)
    person = _create_person(client, "Anyi")
    expense = _create_expense(
        client,
        str(card["id"]),
        [{"person_id": person["id"], "split_type": "EQUAL"}],
        total_amount="40000",
        purchase_date="2026-10-20",
        installments_count=3,
    )
    _create_refund(
        client,
        str(card["id"]),
        expense_id=str(expense["id"]),
        amount="10000",
        refund_date="2026-11-05",
        destination="EXTERNAL",
    )

    november = _summary(client, "2026-11")
    card_summary = _card(november, str(card["id"]))
    assert _amount(card_summary["total_due"]) == Decimal("13334")
    assert _amount(card_summary["external_refunds_applied"]) == Decimal("-10000")
    assert _amount(card_summary["out_of_pocket"]) == Decimal("3334")
    assert _amount(card_summary["unapplied_refund_balance"]) == Decimal("0")
    active = november["active_installments"][0]
    assert _amount(active["net_amount"]) == Decimal("3334")

    december = _summary(client, "2026-12")
    december_card = _card(december, str(card["id"]))
    assert _amount(december_card["external_refunds_applied"]) == Decimal("0")
    assert _amount(december_card["out_of_pocket"]) == Decimal("13333")

    assert len(november["refund_items"]) == 1
    assert _amount(november["refund_items"][0]["amount"]) == Decimal("-10000")


def test_standalone_card_refund_splits_proportionally_rf09(client: TestClient) -> None:
    card = _create_card(client)
    anyi = _create_person(client, "Anyi")
    augusto = _create_person(client, "Augusto")
    _create_expense(
        client,
        str(card["id"]),
        [
            {"person_id": anyi["id"], "split_type": "PERCENTAGE", "percentage": "60.00"},
            {"person_id": augusto["id"], "split_type": "PERCENTAGE", "percentage": "40.00"},
        ],
        total_amount="40000",
        purchase_date="2026-10-20",
        installments_count=1,
    )
    _create_refund(
        client,
        str(card["id"]),
        amount="10000",
        refund_date="2026-10-20",
        destination="CARD",
        notes="Goodwill",
    )

    november = _summary(client, "2026-11")
    card_summary = _card(november, str(card["id"]))
    assert _amount(card_summary["card_refunds_applied"]) == Decimal("-10000")
    assert _amount(card_summary["credit_balance_carried"]) == Decimal("0")
    assert _amount(card_summary["total_due"]) == Decimal("30000")

    anyi_row = _person(november, str(anyi["id"]))
    augusto_row = _person(november, str(augusto["id"]))
    assert _amount(anyi_row["totals_by_currency"]["CLP"]) == Decimal("18000")
    assert _amount(augusto_row["totals_by_currency"]["CLP"]) == Decimal("12000")

    breakdowns = {row["person_id"]: row for row in card_summary["by_person"]}
    assert _amount(breakdowns[str(anyi["id"])]["card_refund_share"]) == Decimal("-6000")
    assert _amount(breakdowns[str(augusto["id"])]["card_refund_share"]) == Decimal("-4000")
    assert _amount(november["refund_items"][0]["amount"]) == Decimal("-10000")
    assert november["refund_items"][0]["description"] == "Goodwill"


def test_standalone_external_refund_stays_unapplied_rf08(client: TestClient) -> None:
    card = _create_card(client)
    person = _create_person(client, "Anyi")
    _create_expense(
        client,
        str(card["id"]),
        [{"person_id": person["id"], "split_type": "EQUAL"}],
        total_amount="10000",
        purchase_date="2026-10-20",
        installments_count=1,
    )
    _create_refund(
        client,
        str(card["id"]),
        amount="5000",
        refund_date="2026-11-05",
        destination="EXTERNAL",
    )

    november = _summary(client, "2026-11")
    card_summary = _card(november, str(card["id"]))
    assert _amount(card_summary["external_refunds_applied"]) == Decimal("0")
    assert _amount(card_summary["unapplied_refund_balance"]) == Decimal("5000")
    assert _amount(card_summary["total_due"]) == Decimal("10000")
    assert _amount(card_summary["out_of_pocket"]) == Decimal("10000")
    assert _amount(card_summary["by_person"][0]["external_refund_share"]) == Decimal("0")

    december = _summary(client, "2026-12")
    december_card = _card(december, str(card["id"]))
    assert _amount(december_card["unapplied_refund_balance"]) == Decimal("5000")
    assert _amount(december_card["total_due"]) == Decimal("0")


def test_maintenance_is_calculated_on_gross_and_offset_by_card_credit_rf13(
    client: TestClient,
) -> None:
    card = _create_card(client, default_monthly_fee="5000")
    person = _create_person(client, "Anyi")
    _create_expense(
        client,
        str(card["id"]),
        [{"person_id": person["id"], "split_type": "EQUAL"}],
        total_amount="50000",
        purchase_date="2026-10-16",
        installments_count=1,
    )
    _create_refund(
        client,
        str(card["id"]),
        amount="55000",
        refund_date="2026-10-20",
        destination="CARD",
    )

    november = _summary(client, "2026-11")
    card_summary = _card(november, str(card["id"]))
    assert _amount(card_summary["purchases_total"]) == Decimal("50000")
    assert _amount(card_summary["maintenance_fee"]) == Decimal("5000")
    assert _amount(card_summary["card_refunds_applied"]) == Decimal("-55000")
    assert _amount(card_summary["total_due"]) == Decimal("0")
    assert _amount(card_summary["credit_balance_carried"]) == Decimal("0")

    breakdown = card_summary["by_person"][0]
    assert _amount(breakdown["fee_share"]) == Decimal("5000")
    assert _amount(breakdown["amount_due"]) == Decimal("55000")
    assert _amount(breakdown["card_refund_share"]) == Decimal("-55000")
    assert _amount(breakdown["net_card_due"]) == Decimal("0")


def test_dashboard_quadrature_invariants_rf10_rf11(client: TestClient) -> None:
    clp_card = _create_card(client, name="Visa", currency="CLP")
    usd_card = _create_card(client, name="Mastercard", currency="USD")
    anyi = _create_person(client, "Anyi")
    augusto = _create_person(client, "Augusto")

    clp_expense = _create_expense(
        client,
        str(clp_card["id"]),
        [
            {"person_id": anyi["id"], "split_type": "PERCENTAGE", "percentage": "60.00"},
            {"person_id": augusto["id"], "split_type": "PERCENTAGE", "percentage": "40.00"},
        ],
        total_amount="120000",
        purchase_date="2026-10-10",
        installments_count=3,
    )
    usd_expense = _create_expense(
        client,
        str(usd_card["id"]),
        [
            {"person_id": anyi["id"], "split_type": "EQUAL"},
            {"person_id": augusto["id"], "split_type": "EQUAL"},
        ],
        total_amount="90.00",
        purchase_date="2026-10-10",
        installments_count=3,
    )
    _create_refund(
        client,
        str(clp_card["id"]),
        expense_id=str(clp_expense["id"]),
        amount="20000",
        refund_date="2026-10-20",
        destination="CARD",
    )
    _create_refund(
        client,
        str(clp_card["id"]),
        amount="5000",
        refund_date="2026-10-21",
        destination="CARD",
    )
    _create_refund(
        client,
        str(usd_card["id"]),
        expense_id=str(usd_expense["id"]),
        amount="20.00",
        refund_date="2026-10-20",
        destination="EXTERNAL",
    )

    november = _summary(client, "2026-11")

    for currency in ("CLP", "USD"):
        cards = [c for c in november["by_card"] if c["currency"] == currency]
        card_total = sum((_amount(c["total_due"]) for c in cards), Decimal("0"))
        person_total = sum(
            (_amount(p["totals_by_currency"].get(currency, "0")) for p in november["by_person"]),
            Decimal("0"),
        )
        assert _amount(november["totals_by_currency"][currency]) == card_total
        assert _amount(november["totals_by_currency"][currency]) == person_total

        card_out = sum((_amount(c["out_of_pocket"]) for c in cards), Decimal("0"))
        person_out = sum(
            (
                _amount(p["out_of_pocket_by_currency"].get(currency, "0"))
                for p in november["by_person"]
            ),
            Decimal("0"),
        )
        assert _amount(november["out_of_pocket_by_currency"][currency]) == card_out
        assert _amount(november["out_of_pocket_by_currency"][currency]) == person_out

    for card_summary in november["by_card"]:
        refund_share_total = sum(
            (_amount(row["card_refund_share"]) for row in card_summary["by_person"]),
            Decimal("0"),
        )
        external_share_total = sum(
            (_amount(row["external_refund_share"]) for row in card_summary["by_person"]),
            Decimal("0"),
        )
        assert refund_share_total == _amount(card_summary["card_refunds_applied"])
        assert external_share_total == _amount(card_summary["external_refunds_applied"])

    assert _amount(november["totals_by_currency"]["CLP"]) >= Decimal("0")
    assert _amount(november["out_of_pocket_by_currency"]["USD"]) >= Decimal("0")


def test_no_refunds_keeps_previous_dashboard_semantics_rf14(client: TestClient) -> None:
    card = _create_card(client)
    person = _create_person(client, "Anyi")
    _create_expense(
        client,
        str(card["id"]),
        [{"person_id": person["id"], "split_type": "EQUAL"}],
        total_amount="20000",
        purchase_date="2026-10-20",
        installments_count=2,
    )

    november = _summary(client, "2026-11")
    card_summary = _card(november, str(card["id"]))
    assert _amount(card_summary["purchases_total"]) == Decimal("10000")
    assert _amount(card_summary["total_due"]) == Decimal("10000")
    assert _amount(card_summary["out_of_pocket"]) == Decimal("10000")
    for field in (
        "card_refunds_generated",
        "card_refunds_applied",
        "credit_balance_carried",
        "external_refunds_applied",
        "unapplied_refund_balance",
    ):
        assert _amount(card_summary[field]) == Decimal("0")
    assert november["refund_items"] == []
    assert _amount(november["totals_by_currency"]["CLP"]) == Decimal("10000")
    assert _amount(november["out_of_pocket_by_currency"]["CLP"]) == Decimal("10000")
    person_row = _person(november, str(person["id"]))
    assert _amount(person_row["totals_by_currency"]["CLP"]) == Decimal("10000")
    assert _amount(person_row["out_of_pocket_by_currency"]["CLP"]) == Decimal("10000")
    assert _amount(person_row["refunds_by_currency"].get("CLP", "0")) == Decimal("0")
    assert _amount(november["active_installments"][0]["net_amount"]) == Decimal("10000")


def test_linked_card_refund_can_make_person_net_negative_rf09(client: TestClient) -> None:
    card = _create_card(client)
    anyi = _create_person(client, "Anyi")
    augusto = _create_person(client, "Augusto")

    anyi_expense = _create_expense(
        client,
        str(card["id"]),
        [{"person_id": anyi["id"], "split_type": "EQUAL"}],
        total_amount="10000",
        purchase_date="2026-10-10",
        installments_count=1,
        description="Anyi purchase",
    )
    _create_expense(
        client,
        str(card["id"]),
        [{"person_id": augusto["id"], "split_type": "EQUAL"}],
        total_amount="10000",
        purchase_date="2026-11-10",
        installments_count=1,
        description="Augusto purchase",
    )
    _create_refund(
        client,
        str(card["id"]),
        expense_id=str(anyi_expense["id"]),
        amount="10000",
        refund_date="2026-11-05",
        destination="CARD",
    )

    december = _summary(client, "2026-12")
    card_summary = _card(december, str(card["id"]))
    assert _amount(card_summary["purchases_total"]) == Decimal("10000")
    assert _amount(card_summary["card_refunds_generated"]) == Decimal("-10000")
    assert _amount(card_summary["card_refunds_applied"]) == Decimal("-10000")
    assert _amount(card_summary["total_due"]) == Decimal("0")

    anyi_row = _person(december, str(anyi["id"]))
    augusto_row = _person(december, str(augusto["id"]))
    assert _amount(anyi_row["totals_by_currency"]["CLP"]) == Decimal("-10000")
    assert _amount(augusto_row["totals_by_currency"]["CLP"]) == Decimal("10000")
    assert _amount(december["totals_by_currency"]["CLP"]) == Decimal("0")


def test_card_refund_after_all_installments_stays_carried_rf07(client: TestClient) -> None:
    card = _create_card(client)
    person = _create_person(client, "Anyi")
    _create_expense(
        client,
        str(card["id"]),
        [{"person_id": person["id"], "split_type": "EQUAL"}],
        total_amount="10000",
        purchase_date="2026-10-10",
        installments_count=1,
    )
    _create_refund(
        client,
        str(card["id"]),
        amount="10000",
        refund_date="2027-02-05",
        destination="CARD",
    )

    march = _summary(client, "2027-03")

    assert len(march["by_card"]) == 1
    card_summary = march["by_card"][0]
    assert _amount(card_summary["purchases_total"]) == Decimal("0")
    assert _amount(card_summary["card_refunds_applied"]) == Decimal("0")
    assert _amount(card_summary["credit_balance_carried"]) == Decimal("10000")
    assert _amount(card_summary["total_due"]) == Decimal("0")
    assert len(march["refund_items"]) == 1
    assert _amount(march["refund_items"][0]["amount"]) == Decimal("-10000")
