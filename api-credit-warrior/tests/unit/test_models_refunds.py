import uuid
from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Card, CurrencyEnum, Expense, Refund, RefundDestinationEnum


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


def _create_expense(db_session: Session, card: Card) -> Expense:
    expense = Expense(
        card_id=card.id,
        description="MercadoLibre order",
        total_amount=Decimal("40000"),
        purchase_date=date(2026, 10, 20),
        installments_count=3,
    )
    db_session.add(expense)
    db_session.commit()
    db_session.refresh(expense)
    return expense


def test_refund_destination_enum_values() -> None:
    assert RefundDestinationEnum.CARD == "CARD"
    assert RefundDestinationEnum.EXTERNAL == "EXTERNAL"
    assert RefundDestinationEnum("CARD") == RefundDestinationEnum.CARD
    assert RefundDestinationEnum("EXTERNAL") == RefundDestinationEnum.EXTERNAL


def test_refund_model_attributes_and_relationships(db_session: Session) -> None:
    card = _create_card(db_session)
    expense = _create_expense(db_session, card)

    refund = Refund(
        card_id=card.id,
        expense_id=expense.id,
        amount=Decimal("10000"),
        refund_date=date(2026, 11, 5),
        destination=RefundDestinationEnum.EXTERNAL,
        notes="Producto no llegó",
    )
    db_session.add(refund)
    db_session.commit()
    db_session.refresh(refund)

    assert isinstance(refund.id, uuid.UUID)
    assert refund.card_id == card.id
    assert refund.expense_id == expense.id
    assert refund.amount == Decimal("10000")
    assert refund.refund_date == date(2026, 11, 5)
    assert refund.destination == RefundDestinationEnum.EXTERNAL
    assert refund.notes == "Producto no llegó"
    assert refund.created_at is not None
    assert refund.updated_at is not None
    assert refund.card.id == card.id
    assert refund.expense is not None
    assert refund.expense.id == expense.id


def test_refund_allows_null_expense_id(db_session: Session) -> None:
    card = _create_card(db_session)

    refund = Refund(
        card_id=card.id,
        expense_id=None,
        amount=Decimal("5000"),
        refund_date=date(2026, 11, 1),
        destination=RefundDestinationEnum.CARD,
    )
    db_session.add(refund)
    db_session.commit()
    db_session.refresh(refund)

    assert refund.expense_id is None
    assert refund.expense is None


def test_refund_check_constraint_rejects_non_positive_amount(db_session: Session) -> None:
    card = _create_card(db_session)

    for invalid_amount in (Decimal("0"), Decimal("-1")):
        refund = Refund(
            card_id=card.id,
            amount=invalid_amount,
            refund_date=date(2026, 11, 1),
            destination=RefundDestinationEnum.CARD,
        )
        db_session.add(refund)
        with pytest.raises(IntegrityError):
            db_session.commit()
        db_session.rollback()


def test_refund_card_fk_restrict_prevents_card_delete(db_session: Session) -> None:
    card = _create_card(db_session)
    refund = Refund(
        card_id=card.id,
        amount=Decimal("1000"),
        refund_date=date(2026, 11, 1),
        destination=RefundDestinationEnum.CARD,
    )
    db_session.add(refund)
    db_session.commit()

    db_session.delete(card)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_refund_expense_fk_restrict_prevents_expense_delete(db_session: Session) -> None:
    card = _create_card(db_session)
    expense = _create_expense(db_session, card)
    refund = Refund(
        card_id=card.id,
        expense_id=expense.id,
        amount=Decimal("10000"),
        refund_date=date(2026, 11, 5),
        destination=RefundDestinationEnum.EXTERNAL,
    )
    db_session.add(refund)
    db_session.commit()

    db_session.delete(expense)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_refund_indexes_are_declared() -> None:
    index_names = {index.name for index in Refund.__table__.indexes}
    assert "ix_refunds_card_id_refund_date" in index_names
    assert "ix_refunds_expense_id_refund_date" in index_names


def test_card_and_expense_refunds_relationships(db_session: Session) -> None:
    card = _create_card(db_session)
    expense = _create_expense(db_session, card)

    refund = Refund(
        card_id=card.id,
        expense_id=expense.id,
        amount=Decimal("10000"),
        refund_date=date(2026, 11, 5),
        destination=RefundDestinationEnum.CARD,
    )
    db_session.add(refund)
    db_session.commit()

    db_session.refresh(card)
    db_session.refresh(expense)

    assert [r.id for r in card.refunds] == [refund.id]
    assert [r.id for r in expense.refunds] == [refund.id]
