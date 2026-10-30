import uuid
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

from fastapi import status
from sqlalchemy.orm import Session

from app.core.exceptions import DomainError, EntityNotFoundError
from app.models.base import RefundDestinationEnum
from app.models.card import Card
from app.models.expense import Expense
from app.models.refund import Refund
from app.repositories.card_repo import CardRepository
from app.repositories.expense_repo import ExpenseRepository
from app.repositories.refund_repo import RefundRepository
from app.schemas.refund import RefundCreate, RefundUpdate
from app.services.billing_engine import currency_quantum

_UNPROCESSABLE = status.HTTP_422_UNPROCESSABLE_CONTENT
_REQUIRED_PATCH_FIELDS = ("card_id", "amount", "refund_date", "destination")


class RefundService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.card_repo = CardRepository(db)
        self.expense_repo = ExpenseRepository(db)
        self.refund_repo = RefundRepository(db)

    def list_refunds(
        self,
        *,
        card_id: uuid.UUID | None = None,
        expense_id: uuid.UUID | None = None,
        destination: RefundDestinationEnum | None = None,
        date_from: date | None = None,
        date_to: date | None = None,
    ) -> list[Refund]:
        return self.refund_repo.list_refunds(
            card_id=card_id,
            expense_id=expense_id,
            destination=destination,
            date_from=date_from,
            date_to=date_to,
        )

    def get_refund(self, refund_id: uuid.UUID) -> Refund:
        refund = self.refund_repo.get_by_id(refund_id)
        if refund is None:
            raise EntityNotFoundError("Refund", refund_id)
        return refund

    def create_refund(self, payload: RefundCreate) -> Refund:
        card = self._get_card(payload.card_id)
        expense = self._get_expense(payload.expense_id) if payload.expense_id else None
        normalized_amount = self._validate_domain_rules(
            card=card,
            expense=expense,
            refund_date=payload.refund_date,
            amount=payload.amount,
        )
        return self.refund_repo.create(
            payload.model_copy(update={"amount": normalized_amount})
        )

    def update_refund(self, refund_id: uuid.UUID, payload: RefundUpdate) -> Refund:
        refund = self.get_refund(refund_id)
        provided = payload.model_dump(exclude_unset=True)

        for field in _REQUIRED_PATCH_FIELDS:
            if field in provided and provided[field] is None:
                raise DomainError(
                    f"{field} cannot be null.",
                    status_code=_UNPROCESSABLE,
                )

        card_id = provided.get("card_id", refund.card_id)
        expense_id = provided["expense_id"] if "expense_id" in provided else refund.expense_id
        refund_date = provided.get("refund_date", refund.refund_date)
        amount = provided.get("amount", refund.amount)

        card = self._get_card(card_id)
        expense = self._get_expense(expense_id) if expense_id is not None else None
        normalized_amount = self._validate_domain_rules(
            card=card,
            expense=expense,
            refund_date=refund_date,
            amount=amount,
            exclude_refund_id=refund.id,
        )

        update_payload = payload
        if "amount" in provided or "card_id" in provided:
            update_payload = payload.model_copy(update={"amount": normalized_amount})
        return self.refund_repo.update(refund, update_payload)

    def delete_refund(self, refund_id: uuid.UUID) -> None:
        refund = self.get_refund(refund_id)
        self.refund_repo.delete(refund)

    def _get_card(self, card_id: uuid.UUID) -> Card:
        card = self.card_repo.get_by_id(card_id)
        if card is None:
            raise EntityNotFoundError("Card", card_id)
        return card

    def _get_expense(self, expense_id: uuid.UUID) -> Expense:
        expense = self.expense_repo.get_by_id(expense_id)
        if expense is None:
            raise EntityNotFoundError("Expense", expense_id)
        return expense

    def _validate_domain_rules(
        self,
        *,
        card: Card,
        expense: Expense | None,
        refund_date: date,
        amount: Decimal,
        exclude_refund_id: uuid.UUID | None = None,
    ) -> Decimal:
        if expense is not None:
            if expense.card_id != card.id:
                raise DomainError(
                    "Expense does not belong to the specified card.",
                    status_code=_UNPROCESSABLE,
                )
            if refund_date < expense.purchase_date:
                raise DomainError(
                    "refund_date cannot be earlier than the expense purchase_date.",
                    status_code=_UNPROCESSABLE,
                )

        quantum = currency_quantum(card.currency)
        normalized_amount = Decimal(amount).quantize(quantum, rounding=ROUND_HALF_UP)
        if normalized_amount <= Decimal("0"):
            raise DomainError(
                "amount must be greater than zero after currency normalization.",
                status_code=_UNPROCESSABLE,
            )

        if expense is not None:
            already_refunded = self.refund_repo.sum_amount_by_expense(
                expense.id,
                exclude_refund_id=exclude_refund_id,
            )
            if already_refunded + normalized_amount > expense.total_amount:
                raise DomainError(
                    "Total refunded amount cannot exceed the expense total_amount.",
                    status_code=_UNPROCESSABLE,
                )

        return normalized_amount
