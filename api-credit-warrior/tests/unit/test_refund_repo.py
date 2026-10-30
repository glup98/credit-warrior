import uuid
from datetime import date
from decimal import Decimal

from sqlalchemy.orm import Session

from app.models import (
    Card,
    CurrencyEnum,
    Expense,
    RefundDestinationEnum,
)
from app.repositories.refund_repo import RefundRepository
from app.schemas.refund import RefundCreate, RefundUpdate


def _create_card(db_session: Session, name: str = "Visa Santander") -> Card:
    card = Card(
        name=name,
        currency=CurrencyEnum.CLP,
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
    description: str = "MercadoLibre order",
) -> Expense:
    expense = Expense(
        card_id=card.id,
        description=description,
        total_amount=Decimal("40000"),
        purchase_date=date(2026, 10, 20),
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


def test_create_persists_refund(db_session: Session) -> None:
    repo = RefundRepository(db_session)
    card = _create_card(db_session)
    expense = _create_expense(db_session, card)

    refund = repo.create(_payload(card, expense=expense))

    assert isinstance(refund.id, uuid.UUID)
    assert refund.card_id == card.id
    assert refund.expense_id == expense.id
    assert refund.amount == Decimal("10000")
    assert refund.refund_date == date(2026, 11, 5)
    assert refund.destination == RefundDestinationEnum.EXTERNAL
    assert refund.notes == "Product did not arrive"
    assert refund.created_at is not None


def test_get_by_id_returns_none_for_unknown_id(db_session: Session) -> None:
    repo = RefundRepository(db_session)

    assert repo.get_by_id(uuid.uuid4()) is None


def test_get_by_id_returns_existing_refund(db_session: Session) -> None:
    repo = RefundRepository(db_session)
    card = _create_card(db_session)
    refund = repo.create(_payload(card))

    assert repo.get_by_id(refund.id) is not None
    assert repo.get_by_id(refund.id).id == refund.id  # type: ignore[union-attr]


def test_list_refunds_orders_by_refund_date_desc(db_session: Session) -> None:
    repo = RefundRepository(db_session)
    card = _create_card(db_session)
    older = repo.create(_payload(card, refund_date=date(2026, 10, 1)))
    newer = repo.create(_payload(card, refund_date=date(2026, 12, 1)))
    middle = repo.create(_payload(card, refund_date=date(2026, 11, 1)))

    assert [refund.id for refund in repo.list_refunds()] == [
        newer.id,
        middle.id,
        older.id,
    ]


def test_list_refunds_filters_by_card(db_session: Session) -> None:
    repo = RefundRepository(db_session)
    first_card = _create_card(db_session, name="Visa")
    second_card = _create_card(db_session, name="Mastercard")
    expected = repo.create(_payload(first_card))
    repo.create(_payload(second_card))

    refunds = repo.list_refunds(card_id=first_card.id)

    assert [refund.id for refund in refunds] == [expected.id]


def test_list_refunds_filters_by_expense(db_session: Session) -> None:
    repo = RefundRepository(db_session)
    card = _create_card(db_session)
    first_expense = _create_expense(db_session, card, description="First")
    second_expense = _create_expense(db_session, card, description="Second")
    expected = repo.create(_payload(card, expense=first_expense))
    repo.create(_payload(card, expense=second_expense))
    repo.create(_payload(card))

    refunds = repo.list_refunds(expense_id=first_expense.id)

    assert [refund.id for refund in refunds] == [expected.id]


def test_list_refunds_filters_by_destination(db_session: Session) -> None:
    repo = RefundRepository(db_session)
    card = _create_card(db_session)
    expected = repo.create(_payload(card, destination=RefundDestinationEnum.CARD))
    repo.create(_payload(card, destination=RefundDestinationEnum.EXTERNAL))

    refunds = repo.list_refunds(destination=RefundDestinationEnum.CARD)

    assert [refund.id for refund in refunds] == [expected.id]


def test_list_refunds_filters_by_date_range(db_session: Session) -> None:
    repo = RefundRepository(db_session)
    card = _create_card(db_session)
    repo.create(_payload(card, refund_date=date(2026, 10, 31)))
    expected = repo.create(_payload(card, refund_date=date(2026, 11, 15)))
    repo.create(_payload(card, refund_date=date(2026, 12, 1)))

    refunds = repo.list_refunds(
        date_from=date(2026, 11, 1),
        date_to=date(2026, 11, 30),
    )

    assert [refund.id for refund in refunds] == [expected.id]


def test_sum_amount_by_expense_returns_total(db_session: Session) -> None:
    repo = RefundRepository(db_session)
    card = _create_card(db_session)
    expense = _create_expense(db_session, card)
    repo.create(_payload(card, expense=expense, amount="10000"))
    repo.create(_payload(card, expense=expense, amount="2500"))

    assert repo.sum_amount_by_expense(expense.id) == Decimal("12500")


def test_sum_amount_by_expense_can_exclude_one_refund(db_session: Session) -> None:
    repo = RefundRepository(db_session)
    card = _create_card(db_session)
    expense = _create_expense(db_session, card)
    excluded = repo.create(_payload(card, expense=expense, amount="10000"))
    repo.create(_payload(card, expense=expense, amount="2500"))

    assert repo.sum_amount_by_expense(
        expense.id,
        exclude_refund_id=excluded.id,
    ) == Decimal("2500")


def test_sum_amount_by_expense_returns_zero_without_refunds(db_session: Session) -> None:
    repo = RefundRepository(db_session)
    card = _create_card(db_session)
    expense = _create_expense(db_session, card)

    assert repo.sum_amount_by_expense(expense.id) == Decimal("0")


def test_update_applies_only_provided_fields(db_session: Session) -> None:
    repo = RefundRepository(db_session)
    card = _create_card(db_session)
    refund = repo.create(_payload(card, destination=RefundDestinationEnum.EXTERNAL))

    updated = repo.update(
        refund,
        RefundUpdate(amount=Decimal("7500"), notes="Partial refund"),
    )

    assert updated.amount == Decimal("7500")
    assert updated.notes == "Partial refund"
    assert updated.destination == RefundDestinationEnum.EXTERNAL


def test_update_can_clear_expense_link(db_session: Session) -> None:
    repo = RefundRepository(db_session)
    card = _create_card(db_session)
    expense = _create_expense(db_session, card)
    refund = repo.create(_payload(card, expense=expense))

    updated = repo.update(refund, RefundUpdate(expense_id=None))

    assert updated.expense_id is None


def test_delete_removes_refund(db_session: Session) -> None:
    repo = RefundRepository(db_session)
    card = _create_card(db_session)
    refund = repo.create(_payload(card))
    refund_id = refund.id

    repo.delete(refund)

    assert repo.get_by_id(refund_id) is None


def test_list_for_dashboard_filters_by_card_ids(db_session: Session) -> None:
    repo = RefundRepository(db_session)
    first_card = _create_card(db_session, name="Visa")
    second_card = _create_card(db_session, name="Mastercard")
    expected = repo.create(_payload(first_card))
    repo.create(_payload(second_card))

    refunds = repo.list_for_dashboard([first_card.id])

    assert [refund.id for refund in refunds] == [expected.id]


def test_list_for_dashboard_without_card_ids_returns_all(db_session: Session) -> None:
    repo = RefundRepository(db_session)
    first_card = _create_card(db_session, name="Visa")
    second_card = _create_card(db_session, name="Mastercard")
    repo.create(_payload(first_card))
    repo.create(_payload(second_card))

    assert len(repo.list_for_dashboard(None)) == 2