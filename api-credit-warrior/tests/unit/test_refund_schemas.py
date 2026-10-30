import uuid
from datetime import UTC, date, datetime
from decimal import Decimal

import pytest
from pydantic import ValidationError

from app.models.base import RefundDestinationEnum
from app.schemas.refund import RefundCreate, RefundResponse, RefundUpdate

CARD_ID = uuid.UUID("11111111-1111-1111-1111-111111111111")
EXPENSE_ID = uuid.UUID("22222222-2222-2222-2222-222222222222")


def _valid_payload(**overrides: object) -> dict[str, object]:
    payload: dict[str, object] = {
        "card_id": CARD_ID,
        "expense_id": EXPENSE_ID,
        "amount": Decimal("10000"),
        "refund_date": date(2026, 11, 5),
        "destination": RefundDestinationEnum.EXTERNAL,
        "notes": "Product did not arrive",
    }
    payload.update(overrides)
    return payload


def test_refund_create_accepts_linked_refund() -> None:
    refund = RefundCreate(**_valid_payload())

    assert refund.card_id == CARD_ID
    assert refund.expense_id == EXPENSE_ID
    assert refund.amount == Decimal("10000")
    assert refund.refund_date == date(2026, 11, 5)
    assert refund.destination == RefundDestinationEnum.EXTERNAL
    assert refund.notes == "Product did not arrive"


def test_refund_create_accepts_standalone_refund_without_expense() -> None:
    payload = _valid_payload()
    payload.pop("expense_id")

    refund = RefundCreate(**payload)

    assert refund.expense_id is None


@pytest.mark.parametrize("invalid_amount", [Decimal("0"), Decimal("-1"), Decimal("-0.01")])
def test_refund_create_rejects_non_positive_amount(invalid_amount: Decimal) -> None:
    with pytest.raises(ValidationError):
        RefundCreate(**_valid_payload(amount=invalid_amount))


def test_refund_create_rejects_more_than_two_decimals() -> None:
    with pytest.raises(ValidationError):
        RefundCreate(**_valid_payload(amount=Decimal("10.001")))


def test_refund_create_rejects_unknown_fields() -> None:
    with pytest.raises(ValidationError):
        RefundCreate(**_valid_payload(unexpected="value"))


def test_refund_create_rejects_notes_over_2000_characters() -> None:
    with pytest.raises(ValidationError):
        RefundCreate(**_valid_payload(notes="x" * 2001))


def test_refund_create_rejects_invalid_destination() -> None:
    with pytest.raises(ValidationError):
        RefundCreate(**_valid_payload(destination="BANK_TRANSFER"))


def test_refund_create_requires_card_id() -> None:
    payload = _valid_payload()
    payload.pop("card_id")

    with pytest.raises(ValidationError):
        RefundCreate(**payload)


def test_refund_update_requires_at_least_one_field() -> None:
    with pytest.raises(ValidationError):
        RefundUpdate()


def test_refund_update_allows_clearing_expense_id() -> None:
    update = RefundUpdate(expense_id=None)

    assert update.expense_id is None
    assert update.model_fields_set == {"expense_id"}


def test_refund_update_rejects_non_positive_amount() -> None:
    with pytest.raises(ValidationError):
        RefundUpdate(amount=Decimal("0"))


def test_refund_update_rejects_unknown_fields() -> None:
    with pytest.raises(ValidationError):
        RefundUpdate(unexpected="value")


def test_refund_response_serializes_fields() -> None:
    response = RefundResponse(
        id=uuid.uuid4(),
        card_id=CARD_ID,
        expense_id=None,
        amount=Decimal("5000"),
        refund_date=date(2026, 11, 1),
        destination=RefundDestinationEnum.CARD,
        notes=None,
        created_at=datetime(2026, 11, 1, 10, 0, tzinfo=UTC),
        updated_at=datetime(2026, 11, 1, 10, 0, tzinfo=UTC),
    )

    dumped = response.model_dump(mode="json")

    assert dumped["amount"] == "5000"
    assert dumped["destination"] == "CARD"
    assert dumped["expense_id"] is None
