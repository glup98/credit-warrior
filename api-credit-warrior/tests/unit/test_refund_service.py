import uuid
from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy.orm import Session

from app.core.exceptions import DomainError, EntityNotFoundError
from app.models import Card, CurrencyEnum, Expense, RefundDestinationEnum
from app.schemas.refund import RefundCreate, RefundUpdate
from app.services.refund_service import RefundService


def _create_card(
    db_session: Session,
    name: str = "Visa Santander",
    currency: CurrencyEnum = CurrencyEnum.CLP,
) -> Card:
    card = Card(
        name=name,
        currency=currency,
        closing_day=25,
        due_day=10,
    )
    db_session.add(card)
    db_session.commit()
    db_session.refresh(card)
    return card


def _create_expense(
    db_session: Session,
    card: Card,
    total_amount: str = "40000",
    purchase_date: date = date(2026, 10, 20),
) -> Expense:
    expense = Expense(
        card_id=card.id,
        description="MercadoLibre order",
        total_amount=Decimal(total_amount),
        purchase_date=purchase_date,
        installments_count=3,
    )
    db_session.add(expense)
    db_session.commit()
    db_session.refresh(expense)
    return expense


def _payload(
    card: Card,
    *,
    expense: Expense | None = None,
    amount: str = "10000",
    refund_date: date = date(2026, 11, 5),
    destination: RefundDestinationEnum = RefundDestinationEnum.EXTERNAL,
    notes: str | None = "Product did not arrive",
) -> RefundCreate:
    return RefundCreate(
        card_id=card.id,
        expense_id=expense.id if expense is not None else None,
        amount=Decimal(amount),
        refund_date=refund_date,
        destination=destination,
        notes=notes,
    )


def _assert_status(exc_info: pytest.ExceptionInfo[DomainError], status_code: int) -> None:
    assert exc_info.value.status_code == status_code


def test_create_refund_normalizes_clp_amount(db_session: Session) -> None:
    service = RefundService(db_session)
    card = _create_card(db_session)

    refund = service.create_refund(_payload(card, amount="1000.6"))

    assert refund.amount == Decimal("1001")


def test_create_refund_preserves_usd_cents(db_session: Session) -> None:
    service = RefundService(db_session)
    card = _create_card(db_session, currency=CurrencyEnum.USD)

    refund = service.create_refund(_payload(card, amount="10.01"))

    assert refund.amount == Decimal("10.01")


def test_create_refund_rejects_missing_card(db_session: Session) -> None:
    service = RefundService(db_session)
    card = _create_card(db_session)
    payload = _payload(card)
    payload = payload.model_copy(update={"card_id": uuid.uuid4()})

    with pytest.raises(EntityNotFoundError) as exc_info:
        service.create_refund(payload)

    _assert_status(exc_info, 404)


def test_create_refund_rejects_missing_expense(db_session: Session) -> None:
    service = RefundService(db_session)
    card = _create_card(db_session)
    payload = _payload(card)
    payload = payload.model_copy(update={"expense_id": uuid.uuid4()})

    with pytest.raises(EntityNotFoundError) as exc_info:
        service.create_refund(payload)

    _assert_status(exc_info, 404)


def test_create_refund_rejects_expense_from_another_card(db_session: Session) -> None:
    service = RefundService(db_session)
    first_card = _create_card(db_session, name="Visa")
    second_card = _create_card(db_session, name="Mastercard")
    expense = _create_expense(db_session, first_card)

    with pytest.raises(DomainError) as exc_info:
        service.create_refund(_payload(second_card, expense=expense))

    _assert_status(exc_info, 422)


def test_create_refund_rejects_date_before_purchase(db_session: Session) -> None:
    service = RefundService(db_session)
    card = _create_card(db_session)
    expense = _create_expense(db_session, card, purchase_date=date(2026, 10, 20))

    with pytest.raises(DomainError) as exc_info:
        service.create_refund(
            _payload(card, expense=expense, refund_date=date(2026, 10, 19))
        )

    _assert_status(exc_info, 422)


def test_create_refund_rejects_sum_exceeding_expense_total(db_session: Session) -> None:
    service = RefundService(db_session)
    card = _create_card(db_session)
    expense = _create_expense(db_session, card, total_amount="40000")
    service.create_refund(_payload(card, expense=expense, amount="35000"))

    with pytest.raises(DomainError) as exc_info:
        service.create_refund(_payload(card, expense=expense, amount="10000"))

    _assert_status(exc_info, 422)


def test_create_refund_allows_sum_equal_to_expense_total(db_session: Session) -> None:
    service = RefundService(db_session)
    card = _create_card(db_session)
    expense = _create_expense(db_session, card, total_amount="40000")
    service.create_refund(_payload(card, expense=expense, amount="35000"))

    refund = service.create_refund(_payload(card, expense=expense, amount="5000"))

    assert refund.amount == Decimal("5000")


def test_create_refund_rejects_amount_normalizing_to_zero(db_session: Session) -> None:
    service = RefundService(db_session)
    card = _create_card(db_session)

    with pytest.raises(DomainError) as exc_info:
        service.create_refund(_payload(card, amount="0.4"))

    _assert_status(exc_info, 422)


def test_create_standalone_refund_skips_expense_sum_validation(db_session: Session) -> None:
    service = RefundService(db_session)
    card = _create_card(db_session)
    expense = _create_expense(db_session, card, total_amount="1000")
    service.create_refund(_payload(card, expense=expense, amount="1000"))

    refund = service.create_refund(_payload(card, amount="999999"))

    assert refund.expense_id is None


def test_get_refund_rejects_missing_id(db_session: Session) -> None:
    service = RefundService(db_session)

    with pytest.raises(EntityNotFoundError) as exc_info:
        service.get_refund(uuid.uuid4())

    _assert_status(exc_info, 404)


def test_update_refund_rejects_missing_id(db_session: Session) -> None:
    service = RefundService(db_session)

    with pytest.raises(EntityNotFoundError) as exc_info:
        service.update_refund(uuid.uuid4(), RefundUpdate(amount=Decimal("1000")))

    _assert_status(exc_info, 404)


def test_update_refund_revalidates_merged_amount(db_session: Session) -> None:
    service = RefundService(db_session)
    card = _create_card(db_session)
    expense = _create_expense(db_session, card, total_amount="40000")
    refund = service.create_refund(_payload(card, expense=expense, amount="10000"))

    with pytest.raises(DomainError) as exc_info:
        service.update_refund(refund.id, RefundUpdate(amount=Decimal("50000")))

    _assert_status(exc_info, 422)


def test_update_refund_excludes_self_from_sum(db_session: Session) -> None:
    service = RefundService(db_session)
    card = _create_card(db_session)
    expense = _create_expense(db_session, card, total_amount="40000")
    refund = service.create_refund(_payload(card, expense=expense, amount="20000"))
    service.create_refund(_payload(card, expense=expense, amount="20000"))

    updated = service.update_refund(refund.id, RefundUpdate(amount=Decimal("15000")))

    assert updated.amount == Decimal("15000")


def test_update_refund_can_clear_expense_link(db_session: Session) -> None:
    service = RefundService(db_session)
    card = _create_card(db_session)
    expense = _create_expense(db_session, card, total_amount="40000")
    refund = service.create_refund(_payload(card, expense=expense, amount="40000"))

    updated = service.update_refund(refund.id, RefundUpdate(expense_id=None))

    assert updated.expense_id is None


def test_update_refund_rejects_expense_from_new_card(db_session: Session) -> None:
    service = RefundService(db_session)
    first_card = _create_card(db_session, name="Visa")
    second_card = _create_card(db_session, name="Mastercard")
    expense = _create_expense(db_session, first_card)
    refund = service.create_refund(_payload(first_card, expense=expense))

    with pytest.raises(DomainError) as exc_info:
        service.update_refund(refund.id, RefundUpdate(card_id=second_card.id))

    _assert_status(exc_info, 422)


def test_update_refund_normalizes_new_amount(db_session: Session) -> None:
    service = RefundService(db_session)
    card = _create_card(db_session)
    refund = service.create_refund(_payload(card, amount="1000"))

    updated = service.update_refund(refund.id, RefundUpdate(amount=Decimal("2500.7")))

    assert updated.amount == Decimal("2501")


def test_update_refund_rejects_explicit_null_required_field(db_session: Session) -> None:
    service = RefundService(db_session)
    card = _create_card(db_session)
    refund = service.create_refund(_payload(card))

    with pytest.raises(DomainError) as exc_info:
        service.update_refund(refund.id, RefundUpdate(card_id=None))

    _assert_status(exc_info, 422)


def test_delete_refund_removes_it(db_session: Session) -> None:
    service = RefundService(db_session)
    card = _create_card(db_session)
    refund = service.create_refund(_payload(card))
    refund_id = refund.id

    service.delete_refund(refund_id)

    with pytest.raises(EntityNotFoundError):
        service.get_refund(refund_id)


def test_delete_refund_rejects_missing_id(db_session: Session) -> None:
    service = RefundService(db_session)

    with pytest.raises(EntityNotFoundError) as exc_info:
        service.delete_refund(uuid.uuid4())

    _assert_status(exc_info, 404)


def test_list_refunds_passes_filters(db_session: Session) -> None:
    service = RefundService(db_session)
    card = _create_card(db_session)
    expected = service.create_refund(_payload(card, destination=RefundDestinationEnum.CARD))
    service.create_refund(_payload(card, destination=RefundDestinationEnum.EXTERNAL))

    refunds = service.list_refunds(destination=RefundDestinationEnum.CARD)

    assert [refund.id for refund in refunds] == [expected.id]
