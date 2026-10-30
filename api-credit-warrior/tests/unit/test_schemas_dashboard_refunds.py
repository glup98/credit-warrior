import uuid
from datetime import date
from decimal import Decimal

from app.models.base import CurrencyEnum, RefundDestinationEnum
from app.schemas.dashboard import (
    ActiveInstallmentItem,
    ActiveInstallmentShare,
    CardMonthlySummary,
    CardPersonBreakdown,
    DashboardSummaryResponse,
    PersonMonthlySummary,
    RefundItem,
)

CARD_ID = uuid.UUID("11111111-1111-1111-1111-111111111111")
PERSON_ID = uuid.UUID("22222222-2222-2222-2222-222222222222")
EXPENSE_ID = uuid.UUID("33333333-3333-3333-3333-333333333333")
REFUND_ID = uuid.UUID("44444444-4444-4444-4444-444444444444")


def _card_summary() -> CardMonthlySummary:
    return CardMonthlySummary(
        card_id=CARD_ID,
        card_name="Visa Santander",
        currency=CurrencyEnum.CLP,
        closing_date=date(2026, 11, 25),
        due_date=date(2026, 12, 10),
        total_due=Decimal("10000"),
        by_person=[],
    )


def test_card_person_breakdown_defaults() -> None:
    breakdown = CardPersonBreakdown(
        person_id=PERSON_ID,
        person_name="Anyi",
        amount_due=Decimal("10000"),
    )

    assert breakdown.card_refund_share == Decimal("0")
    assert breakdown.external_refund_share == Decimal("0")
    assert breakdown.net_card_due == Decimal("0")
    assert breakdown.net_out_of_pocket == Decimal("0")


def test_card_monthly_summary_defaults() -> None:
    summary = _card_summary()

    assert summary.card_refunds_generated == Decimal("0")
    assert summary.card_refunds_applied == Decimal("0")
    assert summary.credit_balance_carried == Decimal("0")
    assert summary.external_refunds_applied == Decimal("0")
    assert summary.unapplied_refund_balance == Decimal("0")
    assert summary.out_of_pocket == Decimal("0")


def test_person_monthly_summary_defaults() -> None:
    summary = PersonMonthlySummary(
        person_id=PERSON_ID,
        person_name="Anyi",
        totals_by_currency={CurrencyEnum.CLP: Decimal("10000")},
    )

    assert summary.out_of_pocket_by_currency == {}
    assert summary.refunds_by_currency == {}


def test_active_installment_item_defaults() -> None:
    item = ActiveInstallmentItem(
        expense_id=EXPENSE_ID,
        description="MercadoLibre order",
        card_id=CARD_ID,
        card_name="Visa Santander",
        currency=CurrencyEnum.CLP,
        purchase_date=date(2026, 10, 20),
        installment_number=1,
        installments_count=3,
        installment_label="1/3",
        installment_amount=Decimal("13334"),
        person_shares=[
            ActiveInstallmentShare(
                person_id=PERSON_ID,
                person_name="Anyi",
                amount=Decimal("13334"),
            )
        ],
    )

    assert item.external_refund_applied == Decimal("0")
    assert item.net_amount == Decimal("0")


def test_dashboard_summary_defaults_refund_collections() -> None:
    summary = DashboardSummaryResponse(
        period="2026-11",
        totals_by_currency={CurrencyEnum.CLP: Decimal("10000")},
        by_card=[],
        by_person=[],
        active_installments=[],
    )

    assert summary.out_of_pocket_by_currency == {}
    assert summary.refund_items == []


def test_refund_item_serializes_negative_amount() -> None:
    item = RefundItem(
        refund_id=REFUND_ID,
        card_id=CARD_ID,
        card_name="Visa Santander",
        expense_id=EXPENSE_ID,
        description="MercadoLibre order",
        amount=Decimal("-10000"),
        destination=RefundDestinationEnum.EXTERNAL,
        refund_date=date(2026, 11, 5),
        notes="Product did not arrive",
    )

    dumped = item.model_dump(mode="json")

    assert Decimal(dumped["amount"]) == Decimal("-10000")
    assert dumped["destination"] == "EXTERNAL"
    assert dumped["expense_id"] == str(EXPENSE_ID)


def test_refund_item_allows_standalone_refund() -> None:
    item = RefundItem(
        refund_id=REFUND_ID,
        card_id=CARD_ID,
        card_name="Visa Santander",
        expense_id=None,
        description="Refund",
        amount=Decimal("-5000"),
        destination=RefundDestinationEnum.CARD,
        refund_date=date(2026, 11, 1),
        notes=None,
    )

    assert item.expense_id is None


def test_existing_dashboard_payload_keeps_its_values() -> None:
    dumped = _card_summary().model_dump(mode="json")

    assert dumped["card_name"] == "Visa Santander"
    assert dumped["currency"] == "CLP"
    assert Decimal(dumped["total_due"]) == Decimal("10000")
    assert dumped["purchases_total"] == "0"
    assert dumped["maintenance_fee"] == "0"
