import uuid
from collections.abc import Sequence
from datetime import date
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models.base import RefundDestinationEnum
from app.models.refund import Refund
from app.schemas.refund import RefundCreate, RefundUpdate


class RefundRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def list_refunds(
        self,
        *,
        card_id: uuid.UUID | None = None,
        expense_id: uuid.UUID | None = None,
        destination: RefundDestinationEnum | None = None,
        date_from: date | None = None,
        date_to: date | None = None,
    ) -> list[Refund]:
        stmt = select(Refund).order_by(
            Refund.refund_date.desc(),
            Refund.created_at.desc(),
            Refund.id.desc(),
        )
        if card_id is not None:
            stmt = stmt.where(Refund.card_id == card_id)
        if expense_id is not None:
            stmt = stmt.where(Refund.expense_id == expense_id)
        if destination is not None:
            stmt = stmt.where(Refund.destination == destination)
        if date_from is not None:
            stmt = stmt.where(Refund.refund_date >= date_from)
        if date_to is not None:
            stmt = stmt.where(Refund.refund_date <= date_to)
        return list(self.db.scalars(stmt).all())

    def get_by_id(self, refund_id: uuid.UUID) -> Refund | None:
        stmt = select(Refund).where(Refund.id == refund_id)
        return self.db.scalar(stmt)

    def create(self, payload: RefundCreate) -> Refund:
        refund = Refund(**payload.model_dump())
        self.db.add(refund)
        self.db.commit()
        self.db.refresh(refund)
        return refund

    def update(self, refund: Refund, payload: RefundUpdate) -> Refund:
        for field, value in payload.model_dump(exclude_unset=True).items():
            setattr(refund, field, value)
        self.db.commit()
        self.db.refresh(refund)
        return refund

    def delete(self, refund: Refund) -> None:
        self.db.delete(refund)
        self.db.commit()

    def sum_amount_by_expense(
        self,
        expense_id: uuid.UUID,
        *,
        exclude_refund_id: uuid.UUID | None = None,
    ) -> Decimal:
        stmt = select(func.coalesce(func.sum(Refund.amount), 0)).where(
            Refund.expense_id == expense_id
        )
        if exclude_refund_id is not None:
            stmt = stmt.where(Refund.id != exclude_refund_id)
        value = self.db.scalar(stmt)
        return Decimal(value) if value is not None else Decimal("0")

    def list_for_dashboard(
        self,
        card_ids: Sequence[uuid.UUID] | None,
    ) -> list[Refund]:
        stmt = (
            select(Refund)
            .options(joinedload(Refund.card))
            .order_by(Refund.refund_date.asc(), Refund.id.asc())
        )
        if card_ids is not None:
            stmt = stmt.where(Refund.card_id.in_(list(card_ids)))
        return list(self.db.scalars(stmt).all())
