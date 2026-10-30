import uuid
from datetime import date
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field

from app.models.base import CurrencyEnum, RefundDestinationEnum


class CardPersonBreakdown(BaseModel):
    person_id: uuid.UUID
    person_name: str
    purchases_amount: Decimal = Field(
        default=Decimal("0"),
        description="Gross installment amount assigned to this person.",
    )
    fee_share: Decimal = Field(
        default=Decimal("0"),
        description="Maintenance fee share for this person; never reduced by refunds.",
    )
    amount_due: Decimal = Field(
        description=(
            "Gross amount due before refunds: purchases_amount + fee_share. "
            "It stays gross even when refunds exist."
        )
    )
    card_refund_share: Decimal = Field(
        default=Decimal("0"),
        description=(
            "Negative or zero. Portion of CARD credits applied against this person, "
            "distributed with the original expense splits when linked, or proportionally "
            "to amount_due for standalone CARD refunds."
        ),
    )
    external_refund_share: Decimal = Field(
        default=Decimal("0"),
        description=(
            "Negative or zero. Portion of EXTERNAL refund coverage assigned to this "
            "person using the original expense splits."
        ),
    )
    net_card_due: Decimal = Field(
        default=Decimal("0"),
        description=(
            "Card debt after CARD credits: amount_due + card_refund_share. "
            "It can be negative, meaning a credit in favor of this person."
        ),
    )
    net_out_of_pocket: Decimal = Field(
        default=Decimal("0"),
        description=(
            "Real cash outlay for this person: net_card_due + external_refund_share."
        ),
    )


class CardMonthlySummary(BaseModel):
    card_id: uuid.UUID
    card_name: str
    currency: CurrencyEnum
    closing_date: date
    due_date: date
    purchases_total: Decimal = Field(
        default=Decimal("0"),
        description="Gross purchases charged by this card in the period.",
    )
    maintenance_fee: Decimal = Field(
        default=Decimal("0"),
        description=(
            "Gross maintenance fee. It is calculated on gross purchases and is never "
            "reduced by refunds."
        ),
    )
    card_refunds_generated: Decimal = Field(
        default=Decimal("0"),
        description=(
            "Negative or zero. CARD credits whose effective payment period is this "
            "period, including credits that exceed the period's charges."
        ),
    )
    card_refunds_applied: Decimal = Field(
        default=Decimal("0"),
        description=(
            "Negative or zero. CARD credit actually applied against this period's "
            "gross due (purchases_total + maintenance_fee)."
        ),
    )
    credit_balance_carried: Decimal = Field(
        default=Decimal("0"),
        description=(
            "Positive or zero. Remaining CARD credit balance after this period; it is "
            "carried forward to the next periods."
        ),
    )
    external_refunds_applied: Decimal = Field(
        default=Decimal("0"),
        description=(
            "Negative or zero. EXTERNAL refund coverage applied to this period's "
            "installments. It does not reduce card debt."
        ),
    )
    unapplied_refund_balance: Decimal = Field(
        default=Decimal("0"),
        description=(
            "Positive or zero. EXTERNAL cash refunded but not yet applied to any "
            "installment as of the close of this period."
        ),
    )
    total_due: Decimal = Field(
        description=(
            "Card debt for the period: purchases_total + maintenance_fee + "
            "card_refunds_applied (card_refunds_applied is negative)."
        )
    )
    out_of_pocket: Decimal = Field(
        default=Decimal("0"),
        description=(
            "Real cash outlay for the period: total_due + external_refunds_applied "
            "(external_refunds_applied is negative)."
        ),
    )
    by_person: list[CardPersonBreakdown]


class PersonMonthlySummary(BaseModel):
    person_id: uuid.UUID
    person_name: str
    totals_by_currency: dict[CurrencyEnum, Decimal] = Field(
        description=(
            "Net card debt per currency after CARD credits "
            "(sum of net_card_due). Identical to the previous behavior when no "
            "refunds exist."
        )
    )
    out_of_pocket_by_currency: dict[CurrencyEnum, Decimal] = Field(
        default_factory=dict,
        description="Real cash outlay per currency (sum of net_out_of_pocket).",
    )
    refunds_by_currency: dict[CurrencyEnum, Decimal] = Field(
        default_factory=dict,
        description=(
            "Negative or zero. Sum of card_refund_share + external_refund_share per "
            "currency."
        ),
    )


class ActiveInstallmentShare(BaseModel):
    person_id: uuid.UUID
    person_name: str
    amount: Decimal = Field(
        description="Gross share of this installment for the person; refunds are not applied here."
    )


class ActiveInstallmentItem(BaseModel):
    expense_id: uuid.UUID
    description: str
    card_id: uuid.UUID
    card_name: str
    currency: CurrencyEnum
    purchase_date: date
    installment_number: int
    installments_count: int
    installment_label: str
    installment_amount: Decimal = Field(
        description="Gross installment amount charged by the card."
    )
    external_refund_applied: Decimal = Field(
        default=Decimal("0"),
        description=(
            "Negative or zero. EXTERNAL refund coverage applied to this installment "
            "in the period."
        ),
    )
    net_amount: Decimal = Field(
        default=Decimal("0"),
        description=(
            "Installment cash after external coverage: "
            "installment_amount + external_refund_applied."
        ),
    )
    person_shares: list[ActiveInstallmentShare] = Field(
        description="Gross person shares; net amounts are exposed in by_person."
    )


class RefundItem(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "refund_id": "44444444-4444-4444-4444-444444444444",
                "card_id": "8f14e45f-ceea-467a-9a18-4b78c2d81e11",
                "card_name": "Visa Santander",
                "expense_id": "9a8b7c6d-1234-5678-9abc-def012345678",
                "description": "MercadoLibre order",
                "amount": "-10000",
                "destination": "CARD",
                "refund_date": "2026-10-20",
                "notes": "Partial refund",
            }
        }
    )

    refund_id: uuid.UUID
    card_id: uuid.UUID
    card_name: str
    expense_id: uuid.UUID | None = Field(
        description="Original expense when linked; null for card-level refunds."
    )
    description: str = Field(
        description="Expense description when linked; notes or 'Refund' otherwise."
    )
    amount: Decimal = Field(
        description=(
            "Negative refund amount for direct sum in the UI. The full refund appears "
            "here, not only the applied portion."
        )
    )
    destination: RefundDestinationEnum = Field(
        description=(
            "CARD: listed in the refund's effective payment period. "
            "EXTERNAL: listed in the calendar month of refund_date."
        )
    )
    refund_date: date = Field(description="Refund date.")
    notes: str | None = Field(description="Optional notes.")


class DashboardSummaryResponse(BaseModel):
    period: str = Field(description="Payment period in YYYY-MM format.")
    totals_by_currency: dict[CurrencyEnum, Decimal] = Field(
        description=(
            "Net card debt per currency: sum of by_card.total_due. When no refunds "
            "exist it keeps the previous meaning."
        )
    )
    out_of_pocket_by_currency: dict[CurrencyEnum, Decimal] = Field(
        default_factory=dict,
        description="Real cash outlay per currency: sum of by_card.out_of_pocket.",
    )
    by_card: list[CardMonthlySummary]
    by_person: list[PersonMonthlySummary]
    active_installments: list[ActiveInstallmentItem]
    refund_items: list[RefundItem] = Field(
        default_factory=list,
        description=(
            "Refunds effective in the period, with negative amounts. CARD refunds "
            "appear in their effective payment period; EXTERNAL refunds appear in the "
            "calendar month of refund_date."
        ),
    )


class DashboardProjectionResponse(BaseModel):
    start_period: str = Field(description="First projected period in YYYY-MM format.")
    months: int = Field(description="Number of projected periods.")
    periods: list[DashboardSummaryResponse] = Field(
        description=(
            "Consecutive monthly summaries. CARD credit and unapplied EXTERNAL cash "
            "balances carry forward between periods."
        )
    )
