import uuid
from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.base import RefundDestinationEnum


class RefundCreate(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
                "card_id": "8f14e45f-ceea-467a-9a18-4b78c2d81e11",
                "expense_id": "9a8b7c6d-1234-5678-9abc-def012345678",
                "amount": "10000",
                "refund_date": "2026-11-05",
                "destination": "EXTERNAL",
                "notes": "Product did not arrive",
            }
        },
    )

    card_id: uuid.UUID = Field(
        ...,
        description="Card that receives the credit (CARD) or the external cash (EXTERNAL).",
    )
    expense_id: uuid.UUID | None = Field(
        default=None,
        description=(
            "Optional original expense. When present it must belong to card_id, "
            "refund_date must be >= expense.purchase_date, and the sum of refunds "
            "for that expense cannot exceed expense.total_amount."
        ),
    )
    amount: Decimal = Field(
        ...,
        gt=Decimal("0"),
        max_digits=14,
        decimal_places=2,
        description=(
            "Positive amount in the card currency. The backend normalizes it to the "
            "currency quantum (CLP -> whole units, USD -> cents) with ROUND_HALF_UP."
        ),
    )
    refund_date: date = Field(
        ...,
        description="Refund date in YYYY-MM-DD format.",
    )
    destination: RefundDestinationEnum = Field(
        ...,
        description=(
            "CARD: credit note that reduces card debt and carries any surplus forward. "
            "EXTERNAL: cash received outside the card; it covers the linked expense "
            "installments without reducing card debt."
        ),
    )
    notes: str | None = Field(
        default=None,
        max_length=2000,
        description="Optional free-form notes, maximum 2000 characters.",
    )


class RefundUpdate(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
                "amount": "7500",
                "notes": "Partial refund",
            }
        },
    )

    card_id: uuid.UUID | None = Field(
        default=None,
        description="New card. If it changes currency, the amount is re-normalized.",
    )
    expense_id: uuid.UUID | None = Field(
        default=None,
        description="New optional expense link. Send null to unlink the refund.",
    )
    amount: Decimal | None = Field(
        default=None,
        gt=Decimal("0"),
        max_digits=14,
        decimal_places=2,
        description="New positive amount; normalized to the card currency quantum.",
    )
    refund_date: date | None = Field(default=None, description="New refund date.")
    destination: RefundDestinationEnum | None = Field(
        default=None,
        description="New destination (CARD or EXTERNAL).",
    )
    notes: str | None = Field(
        default=None,
        max_length=2000,
        description="New notes, maximum 2000 characters. Send null to clear them.",
    )

    @model_validator(mode="after")
    def require_at_least_one_field(self) -> "RefundUpdate":
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided.")
        return self


class RefundResponse(BaseModel):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "id": "44444444-4444-4444-4444-444444444444",
                "card_id": "8f14e45f-ceea-467a-9a18-4b78c2d81e11",
                "expense_id": "9a8b7c6d-1234-5678-9abc-def012345678",
                "amount": "10000",
                "refund_date": "2026-11-05",
                "destination": "EXTERNAL",
                "notes": "Product did not arrive",
                "created_at": "2026-11-05T10:00:00Z",
                "updated_at": "2026-11-05T10:00:00Z",
            }
        },
    )

    id: uuid.UUID
    card_id: uuid.UUID = Field(description="Card associated with the refund.")
    expense_id: uuid.UUID | None = Field(
        description="Original expense when the refund is linked; null for card-level refunds."
    )
    amount: Decimal = Field(
        description=(
            "Refund amount, always positive and normalized to the card currency quantum. "
            "The negative sign is only used by dashboard presentation fields."
        )
    )
    refund_date: date = Field(description="Refund date.")
    destination: RefundDestinationEnum = Field(description="CARD or EXTERNAL.")
    notes: str | None = Field(description="Optional notes.")
    created_at: datetime
    updated_at: datetime
