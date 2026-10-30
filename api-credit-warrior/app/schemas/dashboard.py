import uuid
from datetime import date
from decimal import Decimal

from pydantic import BaseModel, Field

from app.models.base import CurrencyEnum, RefundDestinationEnum


class CardPersonBreakdown(BaseModel):
    person_id: uuid.UUID
    person_name: str
    purchases_amount: Decimal = Decimal("0")
    fee_share: Decimal = Decimal("0")
    amount_due: Decimal
    card_refund_share: Decimal = Decimal("0")
    external_refund_share: Decimal = Decimal("0")
    net_card_due: Decimal = Decimal("0")
    net_out_of_pocket: Decimal = Decimal("0")


class CardMonthlySummary(BaseModel):
    card_id: uuid.UUID
    card_name: str
    currency: CurrencyEnum
    closing_date: date
    due_date: date
    purchases_total: Decimal = Decimal("0")
    maintenance_fee: Decimal = Decimal("0")
    card_refunds_generated: Decimal = Decimal("0")
    card_refunds_applied: Decimal = Decimal("0")
    credit_balance_carried: Decimal = Decimal("0")
    external_refunds_applied: Decimal = Decimal("0")
    unapplied_refund_balance: Decimal = Decimal("0")
    total_due: Decimal
    out_of_pocket: Decimal = Decimal("0")
    by_person: list[CardPersonBreakdown]


class PersonMonthlySummary(BaseModel):
    person_id: uuid.UUID
    person_name: str
    totals_by_currency: dict[CurrencyEnum, Decimal]
    out_of_pocket_by_currency: dict[CurrencyEnum, Decimal] = Field(default_factory=dict)
    refunds_by_currency: dict[CurrencyEnum, Decimal] = Field(default_factory=dict)


class ActiveInstallmentShare(BaseModel):
    person_id: uuid.UUID
    person_name: str
    amount: Decimal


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
    installment_amount: Decimal
    external_refund_applied: Decimal = Decimal("0")
    net_amount: Decimal = Decimal("0")
    person_shares: list[ActiveInstallmentShare]


class RefundItem(BaseModel):
    refund_id: uuid.UUID
    card_id: uuid.UUID
    card_name: str
    expense_id: uuid.UUID | None
    description: str
    amount: Decimal
    destination: RefundDestinationEnum
    refund_date: date
    notes: str | None


class DashboardSummaryResponse(BaseModel):
    period: str
    totals_by_currency: dict[CurrencyEnum, Decimal]
    out_of_pocket_by_currency: dict[CurrencyEnum, Decimal] = Field(default_factory=dict)
    by_card: list[CardMonthlySummary]
    by_person: list[PersonMonthlySummary]
    active_installments: list[ActiveInstallmentItem]
    refund_items: list[RefundItem] = Field(default_factory=list)


class DashboardProjectionResponse(BaseModel):
    start_period: str
    months: int
    periods: list[DashboardSummaryResponse]
