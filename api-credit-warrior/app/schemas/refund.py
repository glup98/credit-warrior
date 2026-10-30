import uuid
from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.base import RefundDestinationEnum


class RefundCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    card_id: uuid.UUID
    expense_id: uuid.UUID | None = None
    amount: Decimal = Field(..., gt=Decimal("0"), max_digits=14, decimal_places=2)
    refund_date: date
    destination: RefundDestinationEnum
    notes: str | None = Field(default=None, max_length=2000)


class RefundUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    card_id: uuid.UUID | None = None
    expense_id: uuid.UUID | None = None
    amount: Decimal | None = Field(
        default=None,
        gt=Decimal("0"),
        max_digits=14,
        decimal_places=2,
    )
    refund_date: date | None = None
    destination: RefundDestinationEnum | None = None
    notes: str | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def require_at_least_one_field(self) -> "RefundUpdate":
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided.")
        return self


class RefundResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    card_id: uuid.UUID
    expense_id: uuid.UUID | None
    amount: Decimal
    refund_date: date
    destination: RefundDestinationEnum
    notes: str | None
    created_at: datetime
    updated_at: datetime
