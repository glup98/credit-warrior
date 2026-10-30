import uuid
from collections import defaultdict
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from sqlalchemy.orm import Session

from app.models.base import CurrencyEnum, RefundDestinationEnum
from app.models.card import Card
from app.models.expense import Expense
from app.models.refund import Refund
from app.repositories.card_fee_repo import CardFeeRepository
from app.repositories.expense_repo import ExpenseRepository
from app.repositories.refund_repo import RefundRepository
from app.schemas.dashboard import (
    ActiveInstallmentItem,
    ActiveInstallmentShare,
    CardMonthlySummary,
    CardPersonBreakdown,
    DashboardProjectionResponse,
    DashboardSummaryResponse,
    PersonMonthlySummary,
    RefundItem,
)
from app.services.billing_engine import (
    CardCreditPeriodResult,
    CreditLotInput,
    ExternalRefundCoverageResult,
    InstallmentRef,
    SplitSpec,
    YearMonth,
    allocate_proportional_amount,
    apply_card_credits,
    compute_default_next_period,
    compute_external_refund_coverage,
    compute_installment_amount,
    compute_person_shares,
    currency_quantum,
    effective_day_of_month,
    get_installment_index,
    payment_to_statement_period,
    prorate_maintenance_fee,
    resolve_card_credit_payment_period,
    resolve_card_monthly_fee,
    resolve_first_payment_period,
)


@dataclass
class _DashboardContext:
    """Immutable per-request state shared by summary and projection calculations."""

    expenses: list[Expense]
    refunds: list[Refund]
    expenses_by_id: dict[uuid.UUID, Expense]
    cards_by_id: dict[uuid.UUID, Card]
    periods: list[YearMonth]
    fee_overrides_by_period: dict[str, dict[uuid.UUID, Decimal]]
    gross_due_by_card_period: dict[uuid.UUID, dict[YearMonth, Decimal]]
    credit_results_by_card: dict[uuid.UUID, dict[YearMonth, CardCreditPeriodResult]]
    effective_period_by_refund: dict[uuid.UUID, YearMonth]
    external_results_by_refund: dict[uuid.UUID, ExternalRefundCoverageResult]


@dataclass
class _ActiveRow:
    expense: Expense
    installment_number: int
    installment_amount: Decimal
    person_shares: list[ActiveInstallmentShare]


def _currency_map() -> dict[CurrencyEnum, Decimal]:
    return {
        CurrencyEnum.CLP: Decimal("0"),
        CurrencyEnum.USD: Decimal("0.00"),
    }


def _month_range(start: YearMonth, end: YearMonth) -> list[YearMonth]:
    months = (end.year - start.year) * 12 + (end.month - start.month)
    return [start.add_months(offset) for offset in range(months + 1)]


class DashboardService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.expense_repo = ExpenseRepository(db)
        self.card_fee_repo = CardFeeRepository(db)
        self.refund_repo = RefundRepository(db)

    def get_monthly_summary(
        self,
        *,
        reference_date: date,
        period: str | None = None,
    ) -> DashboardSummaryResponse:
        target_ym = (
            YearMonth.parse(period)
            if period is not None
            else compute_default_next_period(reference_date)
        )
        expenses = self.expense_repo.list_expenses()
        refunds = self.refund_repo.list_for_dashboard(None)
        history_start = self._credit_history_start(refunds, target_ym)
        context = self._build_context(
            expenses=expenses,
            refunds=refunds,
            start_ym=history_start if history_start is not None else target_ym,
            end_ym=target_ym,
        )
        return self._build_summary(context, target_ym)

    def get_projection(
        self,
        *,
        reference_date: date,
        start_period: str | None = None,
        months: int = 6,
    ) -> DashboardProjectionResponse:
        start_ym = (
            YearMonth.parse(start_period)
            if start_period is not None
            else compute_default_next_period(reference_date)
        )
        target_periods = [start_ym.add_months(offset) for offset in range(months)]
        end_ym = target_periods[-1]
        expenses = self.expense_repo.list_expenses()
        refunds = self.refund_repo.list_for_dashboard(None)
        history_start = self._credit_history_start(refunds, end_ym)
        context_start = (
            history_start
            if history_start is not None and history_start < start_ym
            else start_ym
        )
        context = self._build_context(
            expenses=expenses,
            refunds=refunds,
            start_ym=context_start,
            end_ym=end_ym,
        )
        periods = [self._build_summary(context, target) for target in target_periods]
        return DashboardProjectionResponse(
            start_period=str(start_ym),
            months=months,
            periods=periods,
        )

    def _credit_history_start(
        self,
        refunds: list[Refund],
        end_ym: YearMonth,
    ) -> YearMonth | None:
        candidates: list[YearMonth] = []
        for refund in refunds:
            if refund.destination != RefundDestinationEnum.CARD:
                continue
            card = refund.card
            effective = resolve_card_credit_payment_period(
                refund_date=refund.refund_date,
                closing_day=card.closing_day,
                due_day=card.due_day,
            )
            if effective <= end_ym:
                candidates.append(effective)
        return min(candidates) if candidates else None

    def _split_specs(self, expense: Expense) -> list[SplitSpec]:
        return [
            SplitSpec(
                person_id=split.person_id,
                person_name=split.person.name,
                split_type=split.split_type,
                percentage=split.percentage,
                fixed_amount=split.fixed_amount,
            )
            for split in expense.splits
        ]

    def _expense_installments(self, expense: Expense) -> list[InstallmentRef]:
        card = expense.card
        first_payment = resolve_first_payment_period(
            purchase_date=expense.purchase_date,
            closing_day=card.closing_day,
            due_day=card.due_day,
            first_billing_override=expense.first_billing_override,
        )
        installments: list[InstallmentRef] = []
        for k in range(1, expense.installments_count + 1):
            payment_ym = first_payment.add_months(k - 1)
            installments.append(
                InstallmentRef(
                    period=payment_ym,
                    amount=compute_installment_amount(
                        total_amount=expense.total_amount,
                        installments_count=expense.installments_count,
                        installment_number=k,
                        currency=card.currency,
                    ),
                    due_date=effective_day_of_month(
                        payment_ym.year,
                        payment_ym.month,
                        card.due_day,
                    ),
                )
            )
        return installments

    def _build_context(
        self,
        *,
        expenses: list[Expense],
        refunds: list[Refund],
        start_ym: YearMonth,
        end_ym: YearMonth,
    ) -> _DashboardContext:
        periods = _month_range(start_ym, end_ym)

        cards_by_id: dict[uuid.UUID, Card] = {}
        for expense in expenses:
            cards_by_id[expense.card_id] = expense.card
        for refund in refunds:
            cards_by_id[refund.card_id] = refund.card
        expenses_by_id = {expense.id: expense for expense in expenses}

        fee_records = self.card_fee_repo.get_fees_by_periods([str(p) for p in periods])
        fee_overrides_by_period: dict[str, dict[uuid.UUID, Decimal]] = defaultdict(dict)
        for (card_id, period_str), record in fee_records.items():
            fee_overrides_by_period[period_str][card_id] = record.fee

        purchases_by_card_period: dict[uuid.UUID, dict[YearMonth, Decimal]] = defaultdict(
            lambda: defaultdict(lambda: Decimal("0"))
        )
        for expense in expenses:
            first_payment = resolve_first_payment_period(
                purchase_date=expense.purchase_date,
                closing_day=expense.card.closing_day,
                due_day=expense.card.due_day,
                first_billing_override=expense.first_billing_override,
            )
            for k in range(1, expense.installments_count + 1):
                payment_ym = first_payment.add_months(k - 1)
                if payment_ym < start_ym or payment_ym > end_ym:
                    continue
                purchases_by_card_period[expense.card_id][payment_ym] += (
                    compute_installment_amount(
                        total_amount=expense.total_amount,
                        installments_count=expense.installments_count,
                        installment_number=k,
                        currency=expense.card.currency,
                    )
                )

        gross_due_by_card_period: dict[uuid.UUID, dict[YearMonth, Decimal]] = {}
        for card_id, card in cards_by_id.items():
            card_purchases = purchases_by_card_period.get(card_id, {})
            gross_by_period: dict[YearMonth, Decimal] = {}
            for period in periods:
                purchases_total = card_purchases.get(period, Decimal("0"))
                maintenance_fee = resolve_card_monthly_fee(
                    card_is_active=card.is_active,
                    purchases_total=purchases_total,
                    default_fee=card.default_monthly_fee,
                    override_fee=fee_overrides_by_period.get(str(period), {}).get(card_id),
                    currency=card.currency,
                )
                gross_by_period[period] = purchases_total + maintenance_fee
            gross_due_by_card_period[card_id] = gross_by_period

        credit_lots_by_card: dict[uuid.UUID, list[CreditLotInput]] = defaultdict(list)
        effective_period_by_refund: dict[uuid.UUID, YearMonth] = {}
        for refund in refunds:
            if refund.destination != RefundDestinationEnum.CARD:
                continue
            card = cards_by_id[refund.card_id]
            effective = resolve_card_credit_payment_period(
                refund_date=refund.refund_date,
                closing_day=card.closing_day,
                due_day=card.due_day,
            )
            effective_period_by_refund[refund.id] = effective
            credit_lots_by_card[refund.card_id].append(
                CreditLotInput(
                    refund_id=refund.id,
                    refund_date=refund.refund_date,
                    effective_period=effective,
                    amount=refund.amount,
                    expense_id=refund.expense_id,
                )
            )

        credit_results_by_card: dict[
            uuid.UUID, dict[YearMonth, CardCreditPeriodResult]
        ] = {}
        for card_id, lots in credit_lots_by_card.items():
            card = cards_by_id[card_id]
            results = apply_card_credits(
                periods=periods,
                gross_due_by_period=gross_due_by_card_period.get(card_id, {}),
                credit_lots=lots,
                currency=card.currency,
            )
            credit_results_by_card[card_id] = {result.period: result for result in results}

        external_results_by_refund: dict[uuid.UUID, ExternalRefundCoverageResult] = {}
        linked_refunds: dict[uuid.UUID, list[Refund]] = defaultdict(list)
        for refund in refunds:
            if refund.destination != RefundDestinationEnum.EXTERNAL:
                continue
            if refund.expense_id is None:
                external_results_by_refund[refund.id] = ExternalRefundCoverageResult(
                    coverage=[],
                    remaining=refund.amount,
                )
                continue
            linked_refunds[refund.expense_id].append(refund)

        for expense_id, expense_refunds in linked_refunds.items():
            linked_expense = expenses_by_id.get(expense_id)
            if linked_expense is None:
                continue
            card = cards_by_id[linked_expense.card_id]
            installments = self._expense_installments(linked_expense)
            remaining_by_period = {
                installment.period: installment.amount for installment in installments
            }
            due_date_by_period = {
                installment.period: installment.due_date for installment in installments
            }
            for refund in sorted(
                expense_refunds,
                key=lambda item: (item.refund_date, str(item.id)),
            ):
                current_installments = [
                    InstallmentRef(
                        period=installment.period,
                        amount=remaining_by_period[installment.period],
                        due_date=due_date_by_period[installment.period],
                    )
                    for installment in installments
                ]
                result = compute_external_refund_coverage(
                    refund_amount=refund.amount,
                    refund_date=refund.refund_date,
                    installments=current_installments,
                    currency=card.currency,
                )
                for coverage in result.coverage:
                    remaining_by_period[coverage.period] -= coverage.amount
                external_results_by_refund[refund.id] = result

        return _DashboardContext(
            expenses=expenses,
            refunds=refunds,
            expenses_by_id=expenses_by_id,
            cards_by_id=cards_by_id,
            periods=periods,
            fee_overrides_by_period=dict(fee_overrides_by_period),
            gross_due_by_card_period=gross_due_by_card_period,
            credit_results_by_card=credit_results_by_card,
            effective_period_by_refund=effective_period_by_refund,
            external_results_by_refund=external_results_by_refund,
        )

    def _build_summary(
        self,
        context: _DashboardContext,
        target_ym: YearMonth,
    ) -> DashboardSummaryResponse:
        totals_by_currency = _currency_map()
        out_of_pocket_by_currency = _currency_map()

        card_purchases: dict[uuid.UUID, Decimal] = defaultdict(lambda: Decimal("0"))
        card_person_purchases: dict[uuid.UUID, dict[uuid.UUID, Decimal]] = defaultdict(
            lambda: defaultdict(lambda: Decimal("0"))
        )
        person_names: dict[uuid.UUID, str] = {}
        person_net_card: dict[uuid.UUID, dict[CurrencyEnum, Decimal]] = defaultdict(
            _currency_map
        )
        person_out_of_pocket: dict[uuid.UUID, dict[CurrencyEnum, Decimal]] = defaultdict(
            _currency_map
        )
        person_refunds: dict[uuid.UUID, dict[CurrencyEnum, Decimal]] = defaultdict(
            _currency_map
        )
        active_rows: list[_ActiveRow] = []

        for expense in context.expenses:
            card = expense.card
            first_payment = resolve_first_payment_period(
                purchase_date=expense.purchase_date,
                closing_day=card.closing_day,
                due_day=card.due_day,
                first_billing_override=expense.first_billing_override,
            )
            installment_number = get_installment_index(first_payment, target_ym)
            if not (1 <= installment_number <= expense.installments_count):
                continue

            installment_amount = compute_installment_amount(
                total_amount=expense.total_amount,
                installments_count=expense.installments_count,
                installment_number=installment_number,
                currency=card.currency,
            )
            shares = compute_person_shares(
                installment_amount=installment_amount,
                total_amount=expense.total_amount,
                splits=self._split_specs(expense),
                currency=card.currency,
            )
            card_purchases[card.id] += installment_amount
            share_dtos: list[ActiveInstallmentShare] = []
            for share in shares:
                person_names[share.person_id] = share.person_name
                card_person_purchases[card.id][share.person_id] += share.amount
                share_dtos.append(
                    ActiveInstallmentShare(
                        person_id=share.person_id,
                        person_name=share.person_name,
                        amount=share.amount,
                    )
                )
            active_rows.append(
                _ActiveRow(
                    expense=expense,
                    installment_number=installment_number,
                    installment_amount=installment_amount,
                    person_shares=share_dtos,
                )
            )

        card_maintenance: dict[uuid.UUID, Decimal] = {}
        card_fee_shares: dict[uuid.UUID, dict[uuid.UUID, Decimal]] = {}
        for card_id, purchases_total in card_purchases.items():
            card = context.cards_by_id[card_id]
            maintenance_fee = resolve_card_monthly_fee(
                card_is_active=card.is_active,
                purchases_total=purchases_total,
                default_fee=card.default_monthly_fee,
                override_fee=context.fee_overrides_by_period.get(
                    str(target_ym), {}
                ).get(card_id),
                currency=card.currency,
            )
            card_maintenance[card_id] = maintenance_fee
            participant_ids = list(card_person_purchases[card_id].keys())
            card_fee_shares[card_id] = {
                share.person_id: share.fee_share
                for share in prorate_maintenance_fee(
                    fee=maintenance_fee,
                    participant_ids=participant_ids,
                    currency=card.currency,
                )
            }

        card_generated: dict[uuid.UUID, Decimal] = defaultdict(lambda: Decimal("0"))
        card_applied: dict[uuid.UUID, Decimal] = defaultdict(lambda: Decimal("0"))
        card_carried: dict[uuid.UUID, Decimal] = defaultdict(lambda: Decimal("0"))
        card_refund_shares: dict[uuid.UUID, dict[uuid.UUID, Decimal]] = defaultdict(
            lambda: defaultdict(lambda: Decimal("0"))
        )

        for card_id, results in context.credit_results_by_card.items():
            result = results.get(target_ym)
            if result is None:
                continue
            card_generated[card_id] = result.generated
            card_applied[card_id] = result.applied
            card_carried[card_id] = result.carried
            card = context.cards_by_id[card_id]
            for application in result.applications:
                if application.expense_id is not None:
                    applied_expense = context.expenses_by_id[application.expense_id]
                    shares = compute_person_shares(
                        installment_amount=application.amount,
                        total_amount=applied_expense.total_amount,
                        splits=self._split_specs(applied_expense),
                        currency=card.currency,
                    )
                    for share in shares:
                        person_names[share.person_id] = share.person_name
                        card_refund_shares[card_id][share.person_id] += share.amount
                    continue

                person_amounts = {
                    person_id: card_person_purchases[card_id].get(person_id, Decimal("0"))
                    + card_fee_shares[card_id].get(person_id, Decimal("0"))
                    for person_id in card_person_purchases[card_id]
                }
                for proportional in allocate_proportional_amount(
                    amount=application.amount,
                    person_amounts=person_amounts,
                    currency=card.currency,
                ):
                    card_refund_shares[card_id][proportional.person_id] += (
                        proportional.amount
                    )

        card_external_applied: dict[uuid.UUID, Decimal] = defaultdict(
            lambda: Decimal("0")
        )
        card_unapplied: dict[uuid.UUID, Decimal] = defaultdict(lambda: Decimal("0"))
        card_external_shares: dict[uuid.UUID, dict[uuid.UUID, Decimal]] = defaultdict(
            lambda: defaultdict(lambda: Decimal("0"))
        )
        external_by_expense: dict[uuid.UUID, Decimal] = defaultdict(lambda: Decimal("0"))

        for refund in context.refunds:
            if refund.destination != RefundDestinationEnum.EXTERNAL:
                continue
            if YearMonth.from_date(refund.refund_date) > target_ym:
                continue
            card = context.cards_by_id[refund.card_id]
            external_result = context.external_results_by_refund.get(refund.id)
            if external_result is None:
                continue

            covered_through_target = Decimal("0")
            for coverage in external_result.coverage:
                if coverage.period > target_ym:
                    continue
                covered_through_target += coverage.amount
                if coverage.period != target_ym:
                    continue
                card_external_applied[card.id] += coverage.amount
                if refund.expense_id is None:
                    continue
                covered_expense = context.expenses_by_id[refund.expense_id]
                external_by_expense[covered_expense.id] += coverage.amount
                shares = compute_person_shares(
                    installment_amount=coverage.amount,
                    total_amount=covered_expense.total_amount,
                    splits=self._split_specs(covered_expense),
                    currency=card.currency,
                )
                for share in shares:
                    person_names[share.person_id] = share.person_name
                    card_external_shares[card.id][share.person_id] += share.amount

            if refund.expense_id is None:
                card_unapplied[card.id] += refund.amount
            else:
                card_unapplied[card.id] += refund.amount - covered_through_target

        refund_items: list[RefundItem] = []
        for refund in context.refunds:
            card = context.cards_by_id[refund.card_id]
            if refund.destination == RefundDestinationEnum.CARD:
                if context.effective_period_by_refund.get(refund.id) != target_ym:
                    continue
            elif YearMonth.from_date(refund.refund_date) != target_ym:
                continue
            item_expense = (
                context.expenses_by_id.get(refund.expense_id)
                if refund.expense_id is not None
                else None
            )
            description = (
                item_expense.description
                if item_expense is not None
                else (refund.notes if refund.notes else "Refund")
            )
            refund_items.append(
                RefundItem(
                    refund_id=refund.id,
                    card_id=refund.card_id,
                    card_name=card.name,
                    expense_id=refund.expense_id,
                    description=description,
                    amount=-refund.amount,
                    destination=refund.destination,
                    refund_date=refund.refund_date,
                    notes=refund.notes,
                )
            )

        ordered_card_ids: list[uuid.UUID] = list(card_purchases.keys())
        for refund in context.refunds:
            if refund.card_id in ordered_card_ids:
                continue
            if refund.destination == RefundDestinationEnum.CARD:
                if context.effective_period_by_refund.get(refund.id) == target_ym:
                    ordered_card_ids.append(refund.card_id)
            elif YearMonth.from_date(refund.refund_date) == target_ym:
                ordered_card_ids.append(refund.card_id)
        for card_id, results in context.credit_results_by_card.items():
            if card_id in ordered_card_ids:
                continue
            result = results.get(target_ym)
            if result is not None and (
                result.generated > 0 or result.applied > 0 or result.carried > 0
            ):
                ordered_card_ids.append(card_id)
        for card_id, unapplied in card_unapplied.items():
            if card_id in ordered_card_ids:
                continue
            if unapplied > 0 or card_external_applied[card_id] > 0:
                ordered_card_ids.append(card_id)

        by_card: list[CardMonthlySummary] = []
        for card_id in ordered_card_ids:
            card = context.cards_by_id[card_id]
            quantum = currency_quantum(card.currency)
            zero = Decimal("0").quantize(quantum)

            purchases_total = card_purchases.get(card_id, zero)
            maintenance_fee = card_maintenance.get(card_id, zero)
            fee_map = card_fee_shares.get(card_id, {})
            applied = card_applied.get(card_id, zero)
            external_applied = card_external_applied.get(card_id, zero)
            generated = card_generated.get(card_id, zero)
            carried = card_carried.get(card_id, zero)
            unapplied = card_unapplied.get(card_id, zero)

            person_ids = list(card_person_purchases.get(card_id, {}).keys())
            for extra_id in card_refund_shares.get(card_id, {}):
                if extra_id not in person_ids:
                    person_ids.append(extra_id)
            for extra_id in card_external_shares.get(card_id, {}):
                if extra_id not in person_ids:
                    person_ids.append(extra_id)

            person_breakdown: list[CardPersonBreakdown] = []
            for person_id in person_ids:
                purchases_amount = card_person_purchases.get(card_id, {}).get(
                    person_id, zero
                )
                fee_share = fee_map.get(person_id, zero)
                amount_due = purchases_amount + fee_share
                card_refund_share = -card_refund_shares.get(card_id, {}).get(
                    person_id, zero
                )
                external_refund_share = -card_external_shares.get(card_id, {}).get(
                    person_id, zero
                )
                net_card_due = amount_due + card_refund_share
                net_out_of_pocket = net_card_due + external_refund_share
                person_breakdown.append(
                    CardPersonBreakdown(
                        person_id=person_id,
                        person_name=person_names.get(person_id, ""),
                        purchases_amount=purchases_amount,
                        fee_share=fee_share,
                        amount_due=amount_due,
                        card_refund_share=card_refund_share,
                        external_refund_share=external_refund_share,
                        net_card_due=net_card_due,
                        net_out_of_pocket=net_out_of_pocket,
                    )
                )
                person_names.setdefault(person_id, "")
                person_net_card[person_id][card.currency] += net_card_due
                person_out_of_pocket[person_id][card.currency] += net_out_of_pocket
                person_refunds[person_id][card.currency] += (
                    card_refund_share + external_refund_share
                )

            total_due = purchases_total + maintenance_fee + (-applied)
            out_of_pocket = total_due + (-external_applied)
            statement_ym = payment_to_statement_period(
                target_ym, card.closing_day, card.due_day
            )
            totals_by_currency[card.currency] += total_due
            out_of_pocket_by_currency[card.currency] += out_of_pocket
            by_card.append(
                CardMonthlySummary(
                    card_id=card_id,
                    card_name=card.name,
                    currency=card.currency,
                    closing_date=effective_day_of_month(
                        statement_ym.year,
                        statement_ym.month,
                        card.closing_day,
                    ),
                    due_date=effective_day_of_month(
                        target_ym.year, target_ym.month, card.due_day
                    ),
                    purchases_total=purchases_total,
                    maintenance_fee=maintenance_fee,
                    card_refunds_generated=-generated,
                    card_refunds_applied=-applied,
                    credit_balance_carried=carried,
                    external_refunds_applied=-external_applied,
                    unapplied_refund_balance=unapplied,
                    total_due=total_due,
                    out_of_pocket=out_of_pocket,
                    by_person=person_breakdown,
                )
            )

        by_person = [
            PersonMonthlySummary(
                person_id=person_id,
                person_name=person_names.get(person_id, ""),
                totals_by_currency=dict(currency_totals),
                out_of_pocket_by_currency=dict(
                    person_out_of_pocket[person_id]
                ),
                refunds_by_currency=dict(person_refunds[person_id]),
            )
            for person_id, currency_totals in person_net_card.items()
        ]

        active_items: list[ActiveInstallmentItem] = []
        for row in active_rows:
            expense = row.expense
            external_applied = external_by_expense.get(expense.id, Decimal("0"))
            active_items.append(
                ActiveInstallmentItem(
                    expense_id=expense.id,
                    description=expense.description,
                    card_id=expense.card_id,
                    card_name=expense.card.name,
                    currency=expense.card.currency,
                    purchase_date=expense.purchase_date,
                    installment_number=row.installment_number,
                    installments_count=expense.installments_count,
                    installment_label=(
                        f"{row.installment_number}/{expense.installments_count}"
                    ),
                    installment_amount=row.installment_amount,
                    external_refund_applied=-external_applied,
                    net_amount=row.installment_amount - external_applied,
                    person_shares=row.person_shares,
                )
            )

        return DashboardSummaryResponse(
            period=str(target_ym),
            totals_by_currency=totals_by_currency,
            out_of_pocket_by_currency=out_of_pocket_by_currency,
            by_card=by_card,
            by_person=by_person,
            active_installments=active_items,
            refund_items=refund_items,
        )
