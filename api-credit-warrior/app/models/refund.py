import uuid
from datetime import date
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    CheckConstraint,
    Date,
    Enum,
    ForeignKey,
    Index,
    Numeric,
    Text,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, RefundDestinationEnum, TimestampMixin

if TYPE_CHECKING:
    from app.models.card import Card
    from app.models.expense import Expense


class Refund(Base, TimestampMixin):
    """Refund linked to a card and optionally to the original expense.

    ``amount`` is always stored positive; the negative presentation is a DTO concern.
    """

    __tablename__ = "refunds"
    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_refunds_amount_positive"),
        Index("ix_refunds_card_id_refund_date", "card_id", "refund_date"),
        Index("ix_refunds_expense_id_refund_date", "expense_id", "refund_date"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    card_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("cards.id", ondelete="RESTRICT"),
        nullable=False,
    )
    expense_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("expenses.id", ondelete="RESTRICT"),
        nullable=True,
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    refund_date: Mapped[date] = mapped_column(Date, nullable=False)
    destination: Mapped[RefundDestinationEnum] = mapped_column(
        Enum(RefundDestinationEnum, name="refund_destination_enum"),
        nullable=False,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    card: Mapped["Card"] = relationship("Card", back_populates="refunds")
    expense: Mapped["Expense | None"] = relationship("Expense", back_populates="refunds")
