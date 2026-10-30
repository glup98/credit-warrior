import uuid
from datetime import date
from decimal import Decimal

from app.models.base import CurrencyEnum
from app.services.billing_engine import (
    CreditLotInput,
    ExternalRefundInput,
    InstallmentRef,
    YearMonth,
    allocate_proportional_amount,
    apply_card_credits,
    compute_external_refund_coverage,
    compute_external_refund_coverages,
    resolve_card_credit_payment_period,
)

A = uuid.UUID("00000000-0000-0000-0000-000000000001")
B = uuid.UUID("00000000-0000-0000-0000-000000000002")
C = uuid.UUID("00000000-0000-0000-0000-000000000003")
EXPENSE_ID = uuid.UUID("11111111-1111-1111-1111-111111111111")


def _ym(value: str) -> YearMonth:
    return YearMonth.parse(value)


def _lot(
    refund_id: uuid.UUID,
    effective_period: str,
    amount: str,
    refund_date: date = date(2026, 11, 1),
    expense_id: uuid.UUID | None = None,
) -> CreditLotInput:
    return CreditLotInput(
        refund_id=refund_id,
        refund_date=refund_date,
        effective_period=_ym(effective_period),
        amount=Decimal(amount),
        expense_id=expense_id,
    )


def _installment(period: str, amount: str, due_date: date) -> InstallmentRef:
    return InstallmentRef(period=_ym(period), amount=Decimal(amount), due_date=due_date)


class TestResolveCardCreditPaymentPeriod:
    def test_credit_before_closing_enters_current_statement(self) -> None:
        period = resolve_card_credit_payment_period(
            refund_date=date(2026, 11, 5),
            closing_day=25,
            due_day=10,
        )

        assert period == _ym("2026-12")

    def test_credit_after_closing_enters_next_statement(self) -> None:
        period = resolve_card_credit_payment_period(
            refund_date=date(2026, 11, 26),
            closing_day=25,
            due_day=10,
        )

        assert period == _ym("2027-01")

    def test_due_day_after_closing_day_keeps_statement_period(self) -> None:
        period = resolve_card_credit_payment_period(
            refund_date=date(2026, 11, 5),
            closing_day=25,
            due_day=28,
        )

        assert period == _ym("2026-11")

    def test_credit_on_closing_day_enters_current_statement(self) -> None:
        period = resolve_card_credit_payment_period(
            refund_date=date(2026, 11, 25),
            closing_day=25,
            due_day=10,
        )

        assert period == _ym("2026-12")

    def test_february_closing_day_is_clamped_to_month_end(self) -> None:
        period = resolve_card_credit_payment_period(
            refund_date=date(2026, 2, 28),
            closing_day=31,
            due_day=10,
        )

        assert period == _ym("2026-03")


class TestApplyCardCredits:
    def test_single_credit_fully_applied_to_gross(self) -> None:
        result = apply_card_credits(
            periods=[_ym("2026-12")],
            gross_due_by_period={_ym("2026-12"): Decimal("10000")},
            credit_lots=[_lot(A, "2026-12", "10000", expense_id=EXPENSE_ID)],
            currency=CurrencyEnum.CLP,
        )

        assert len(result) == 1
        period_result = result[0]
        assert period_result.period == _ym("2026-12")
        assert period_result.generated == Decimal("10000")
        assert period_result.opening_balance == Decimal("0")
        assert period_result.applied == Decimal("10000")
        assert period_result.carried == Decimal("0")
        assert len(period_result.applications) == 1
        application = period_result.applications[0]
        assert application.refund_id == A
        assert application.expense_id == EXPENSE_ID
        assert application.amount == Decimal("10000")

    def test_credit_larger_than_gross_carries_forward(self) -> None:
        result = apply_card_credits(
            periods=[_ym("2026-11"), _ym("2026-12")],
            gross_due_by_period={
                _ym("2026-11"): Decimal("1000"),
                _ym("2026-12"): Decimal("800"),
            },
            credit_lots=[_lot(A, "2026-11", "1500")],
            currency=CurrencyEnum.CLP,
        )

        november, december = result
        assert november.applied == Decimal("1000")
        assert november.carried == Decimal("500")
        assert december.opening_balance == Decimal("500")
        assert december.generated == Decimal("0")
        assert december.applied == Decimal("500")
        assert december.carried == Decimal("0")

    def test_credit_without_charges_is_fully_carried(self) -> None:
        result = apply_card_credits(
            periods=[_ym("2026-11")],
            gross_due_by_period={},
            credit_lots=[_lot(A, "2026-11", "500")],
            currency=CurrencyEnum.CLP,
        )

        period_result = result[0]
        assert period_result.applied == Decimal("0")
        assert period_result.carried == Decimal("500")

    def test_future_credit_does_not_apply_to_past_period(self) -> None:
        result = apply_card_credits(
            periods=[_ym("2026-11"), _ym("2026-12")],
            gross_due_by_period={
                _ym("2026-11"): Decimal("1000"),
                _ym("2026-12"): Decimal("1000"),
            },
            credit_lots=[_lot(A, "2026-12", "500")],
            currency=CurrencyEnum.CLP,
        )

        november, december = result
        assert november.applied == Decimal("0")
        assert november.carried == Decimal("0")
        assert december.applied == Decimal("500")
        assert december.carried == Decimal("0")

    def test_credits_are_consumed_in_fifo_order(self) -> None:
        result = apply_card_credits(
            periods=[_ym("2026-11")],
            gross_due_by_period={_ym("2026-11"): Decimal("1000")},
            credit_lots=[
                _lot(B, "2026-11", "600", refund_date=date(2026, 11, 5)),
                _lot(A, "2026-11", "600", refund_date=date(2026, 11, 1)),
            ],
            currency=CurrencyEnum.CLP,
        )

        applications = result[0].applications
        assert [(app.refund_id, app.amount) for app in applications] == [
            (A, Decimal("600")),
            (B, Decimal("400")),
        ]
        assert result[0].carried == Decimal("200")

    def test_lots_before_first_period_form_opening_balance(self) -> None:
        result = apply_card_credits(
            periods=[_ym("2026-12")],
            gross_due_by_period={_ym("2026-12"): Decimal("300")},
            credit_lots=[_lot(A, "2026-11", "500")],
            currency=CurrencyEnum.CLP,
        )

        period_result = result[0]
        assert period_result.opening_balance == Decimal("500")
        assert period_result.generated == Decimal("0")
        assert period_result.applied == Decimal("300")
        assert period_result.carried == Decimal("200")

    def test_credit_between_requested_periods_enters_next_period(self) -> None:
        result = apply_card_credits(
            periods=[_ym("2026-11"), _ym("2027-01")],
            gross_due_by_period={
                _ym("2026-11"): Decimal("1000"),
                _ym("2027-01"): Decimal("1000"),
            },
            credit_lots=[_lot(A, "2026-12", "700")],
            currency=CurrencyEnum.CLP,
        )

        november, january = result
        assert november.applied == Decimal("0")
        assert january.opening_balance == Decimal("700")
        assert january.applied == Decimal("700")

    def test_invariants_hold_for_every_period(self) -> None:
        gross = {
            _ym("2026-11"): Decimal("1000"),
            _ym("2026-12"): Decimal("0"),
            _ym("2027-01"): Decimal("2500"),
        }
        result = apply_card_credits(
            periods=list(gross.keys()),
            gross_due_by_period=gross,
            credit_lots=[
                _lot(A, "2026-11", "1500"),
                _lot(B, "2027-01", "500"),
            ],
            currency=CurrencyEnum.CLP,
        )

        for period_result in result:
            assert (
                period_result.opening_balance + period_result.generated
                == period_result.applied + period_result.carried
            )
            assert period_result.applied == sum(
                (app.amount for app in period_result.applications), Decimal("0")
            )
            assert period_result.applied <= gross.get(period_result.period, Decimal("0"))
            assert period_result.carried >= Decimal("0")

    def test_clp_amounts_are_quantized_to_whole_units(self) -> None:
        result = apply_card_credits(
            periods=[_ym("2026-11")],
            gross_due_by_period={_ym("2026-11"): Decimal("1000")},
            credit_lots=[_lot(A, "2026-11", "1000.6")],
            currency=CurrencyEnum.CLP,
        )

        assert result[0].generated == Decimal("1001")
        assert result[0].applied == Decimal("1000")
        assert result[0].carried == Decimal("1")

    def test_usd_amounts_are_quantized_to_cents(self) -> None:
        result = apply_card_credits(
            periods=[_ym("2026-11")],
            gross_due_by_period={_ym("2026-11"): Decimal("5.00")},
            credit_lots=[_lot(A, "2026-11", "10.005")],
            currency=CurrencyEnum.USD,
        )

        assert result[0].generated == Decimal("10.01")
        assert result[0].applied == Decimal("5.00")
        assert result[0].carried == Decimal("5.01")

    def test_empty_periods_return_empty_result(self) -> None:
        assert (
            apply_card_credits(
                periods=[],
                gross_due_by_period={},
                credit_lots=[_lot(A, "2026-11", "1000")],
                currency=CurrencyEnum.CLP,
            )
            == []
        )


class TestComputeExternalRefundCoverage:
    def test_partial_refund_covers_first_installment(self) -> None:
        result = compute_external_refund_coverage(
            refund_amount=Decimal("10000"),
            refund_date=date(2026, 11, 5),
            installments=[
                _installment("2026-11", "13334", date(2026, 11, 10)),
                _installment("2026-12", "13333", date(2026, 12, 10)),
                _installment("2027-01", "13333", date(2027, 1, 10)),
            ],
            currency=CurrencyEnum.CLP,
        )

        assert len(result.coverage) == 1
        assert result.coverage[0].period == _ym("2026-11")
        assert result.coverage[0].amount == Decimal("10000")
        assert result.remaining == Decimal("0")

    def test_total_refund_covers_every_installment(self) -> None:
        result = compute_external_refund_coverage(
            refund_amount=Decimal("40000"),
            refund_date=date(2026, 11, 5),
            installments=[
                _installment("2026-11", "13334", date(2026, 11, 10)),
                _installment("2026-12", "13333", date(2026, 12, 10)),
                _installment("2027-01", "13333", date(2027, 1, 10)),
            ],
            currency=CurrencyEnum.CLP,
        )

        assert [item.amount for item in result.coverage] == [
            Decimal("13334"),
            Decimal("13333"),
            Decimal("13333"),
        ]
        assert result.remaining == Decimal("0")

    def test_refund_larger_than_installments_keeps_remaining(self) -> None:
        result = compute_external_refund_coverage(
            refund_amount=Decimal("50000"),
            refund_date=date(2026, 11, 5),
            installments=[
                _installment("2026-11", "13334", date(2026, 11, 10)),
                _installment("2026-12", "13333", date(2026, 12, 10)),
                _installment("2027-01", "13333", date(2027, 1, 10)),
            ],
            currency=CurrencyEnum.CLP,
        )

        assert sum((item.amount for item in result.coverage), Decimal("0")) == Decimal("40000")
        assert result.remaining == Decimal("10000")

    def test_installments_due_before_refund_date_are_excluded(self) -> None:
        result = compute_external_refund_coverage(
            refund_amount=Decimal("1000"),
            refund_date=date(2026, 11, 11),
            installments=[
                _installment("2026-11", "1000", date(2026, 11, 10)),
                _installment("2026-12", "1000", date(2026, 12, 10)),
            ],
            currency=CurrencyEnum.CLP,
        )

        assert len(result.coverage) == 1
        assert result.coverage[0].period == _ym("2026-12")
        assert result.coverage[0].amount == Decimal("1000")
        assert result.remaining == Decimal("0")

    def test_installment_due_on_refund_date_is_included(self) -> None:
        result = compute_external_refund_coverage(
            refund_amount=Decimal("1000"),
            refund_date=date(2026, 11, 10),
            installments=[
                _installment("2026-11", "1000", date(2026, 11, 10)),
            ],
            currency=CurrencyEnum.CLP,
        )

        assert result.coverage[0].period == _ym("2026-11")
        assert result.remaining == Decimal("0")

    def test_no_remaining_installments_keeps_full_balance(self) -> None:
        result = compute_external_refund_coverage(
            refund_amount=Decimal("1000"),
            refund_date=date(2027, 2, 1),
            installments=[
                _installment("2026-11", "1000", date(2026, 11, 10)),
            ],
            currency=CurrencyEnum.CLP,
        )

        assert result.coverage == []
        assert result.remaining == Decimal("1000")

    def test_invariant_sum_of_coverage_plus_remaining_equals_refund(self) -> None:
        result = compute_external_refund_coverage(
            refund_amount=Decimal("25000"),
            refund_date=date(2026, 11, 5),
            installments=[
                _installment("2026-11", "13334", date(2026, 11, 10)),
                _installment("2026-12", "13333", date(2026, 12, 10)),
                _installment("2027-01", "13333", date(2027, 1, 10)),
            ],
            currency=CurrencyEnum.CLP,
        )

        assert sum((item.amount for item in result.coverage), Decimal("0")) + result.remaining == (
            Decimal("25000")
        )

    def test_usd_quantization_is_preserved(self) -> None:
        result = compute_external_refund_coverage(
            refund_amount=Decimal("10.00"),
            refund_date=date(2026, 11, 5),
            installments=[
                _installment("2026-11", "3.33", date(2026, 11, 10)),
                _installment("2026-12", "3.33", date(2026, 12, 10)),
                _installment("2027-01", "3.34", date(2027, 1, 10)),
            ],
            currency=CurrencyEnum.USD,
        )

        assert [item.amount for item in result.coverage] == [
            Decimal("3.33"),
            Decimal("3.33"),
            Decimal("3.34"),
        ]
        assert result.remaining == Decimal("0.00")


class TestAllocateProportionalAmount:
    def test_allocates_proportionally_to_amounts(self) -> None:
        shares = allocate_proportional_amount(
            amount=Decimal("10000"),
            person_amounts={A: Decimal("30000"), B: Decimal("10000")},
            currency=CurrencyEnum.CLP,
        )

        assert [(share.person_id, share.amount) for share in shares] == [
            (A, Decimal("7500")),
            (B, Decimal("2500")),
        ]

    def test_rounding_residue_goes_to_last_person_by_uuid(self) -> None:
        shares = allocate_proportional_amount(
            amount=Decimal("10"),
            person_amounts={C: Decimal("1"), A: Decimal("1"), B: Decimal("1")},
            currency=CurrencyEnum.CLP,
        )

        assert [(share.person_id, share.amount) for share in shares] == [
            (A, Decimal("3")),
            (B, Decimal("3")),
            (C, Decimal("4")),
        ]

    def test_usd_residue_goes_to_last_person(self) -> None:
        shares = allocate_proportional_amount(
            amount=Decimal("10.00"),
            person_amounts={A: Decimal("1"), B: Decimal("1"), C: Decimal("1")},
            currency=CurrencyEnum.USD,
        )

        assert [share.amount for share in shares] == [
            Decimal("3.33"),
            Decimal("3.33"),
            Decimal("3.34"),
        ]

    def test_ignores_non_positive_person_amounts(self) -> None:
        shares = allocate_proportional_amount(
            amount=Decimal("50"),
            person_amounts={A: Decimal("0"), B: Decimal("100")},
            currency=CurrencyEnum.CLP,
        )

        assert [(share.person_id, share.amount) for share in shares] == [(B, Decimal("50"))]

    def test_returns_empty_without_participants(self) -> None:
        assert (
            allocate_proportional_amount(
                amount=Decimal("50"),
                person_amounts={},
                currency=CurrencyEnum.CLP,
            )
            == []
        )

    def test_returns_empty_for_non_positive_amount(self) -> None:
        assert (
            allocate_proportional_amount(
                amount=Decimal("0"),
                person_amounts={A: Decimal("100")},
                currency=CurrencyEnum.CLP,
            )
            == []
        )

    def test_sum_of_shares_equals_amount(self) -> None:
        shares = allocate_proportional_amount(
            amount=Decimal("1000"),
            person_amounts={
                A: Decimal("333.33"),
                B: Decimal("333.33"),
                C: Decimal("333.34"),
            },
            currency=CurrencyEnum.USD,
        )

        assert sum((share.amount for share in shares), Decimal("0")) == Decimal("1000")


class TestComputeExternalRefundCoverages:
    def test_single_refund_matches_single_refund_coverage(self) -> None:
        installments = [
            _installment("2026-11", "13334", date(2026, 11, 10)),
            _installment("2026-12", "13333", date(2026, 12, 10)),
            _installment("2027-01", "13333", date(2027, 1, 10)),
        ]

        results = compute_external_refund_coverages(
            refunds=[
                ExternalRefundInput(
                    refund_id=A,
                    amount=Decimal("10000"),
                    refund_date=date(2026, 11, 5),
                )
            ],
            installments=installments,
            currency=CurrencyEnum.CLP,
        )

        assert results[A].coverage == [results[A].coverage[0]]
        assert results[A].coverage[0].period == _ym("2026-11")
        assert results[A].coverage[0].amount == Decimal("10000")
        assert results[A].remaining == Decimal("0")

    def test_multiple_refunds_consume_remaining_installments_sequentially(self) -> None:
        installments = [
            _installment("2026-11", "13334", date(2026, 11, 10)),
            _installment("2026-12", "13333", date(2026, 12, 10)),
            _installment("2027-01", "13333", date(2027, 1, 10)),
        ]

        results = compute_external_refund_coverages(
            refunds=[
                ExternalRefundInput(
                    refund_id=B,
                    amount=Decimal("5000"),
                    refund_date=date(2026, 11, 2),
                ),
                ExternalRefundInput(
                    refund_id=A,
                    amount=Decimal("10000"),
                    refund_date=date(2026, 11, 1),
                ),
            ],
            installments=installments,
            currency=CurrencyEnum.CLP,
        )

        assert [(c.period, c.amount) for c in results[A].coverage] == [
            (_ym("2026-11"), Decimal("10000"))
        ]
        assert [(c.period, c.amount) for c in results[B].coverage] == [
            (_ym("2026-11"), Decimal("3334")),
            (_ym("2026-12"), Decimal("1666")),
        ]
        assert results[B].remaining == Decimal("0")

    def test_refund_after_all_installments_remains_unapplied(self) -> None:
        installments = [
            _installment("2026-11", "1000", date(2026, 11, 10)),
        ]

        results = compute_external_refund_coverages(
            refunds=[
                ExternalRefundInput(
                    refund_id=A,
                    amount=Decimal("500"),
                    refund_date=date(2026, 12, 1),
                )
            ],
            installments=installments,
            currency=CurrencyEnum.CLP,
        )

        assert results[A].coverage == []
        assert results[A].remaining == Decimal("500")

    def test_empty_refund_list_returns_empty_mapping(self) -> None:
        assert (
            compute_external_refund_coverages(
                refunds=[],
                installments=[_installment("2026-11", "1000", date(2026, 11, 10))],
                currency=CurrencyEnum.CLP,
            )
            == {}
        )

    def test_each_refund_preserves_sum_invariant(self) -> None:
        installments = [
            _installment("2026-11", "13334", date(2026, 11, 10)),
            _installment("2026-12", "13333", date(2026, 12, 10)),
        ]
        refunds = [
            ExternalRefundInput(
                refund_id=A,
                amount=Decimal("20000"),
                refund_date=date(2026, 11, 1),
            ),
            ExternalRefundInput(
                refund_id=B,
                amount=Decimal("10000"),
                refund_date=date(2026, 11, 2),
            ),
        ]

        results = compute_external_refund_coverages(
            refunds=refunds,
            installments=installments,
            currency=CurrencyEnum.CLP,
        )

        for refund in refunds:
            result = results[refund.refund_id]
            assert (
                sum((item.amount for item in result.coverage), Decimal("0"))
                + result.remaining
                == refund.amount
            )
