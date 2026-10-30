import uuid
from collections import defaultdict
from datetime import date
from decimal import Decimal

from fastapi import status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import ConflictError, DomainError, EntityNotFoundError
from app.models.base import RefundDestinationEnum
from app.models.expense import Expense
from app.repositories.card_repo import CardRepository
from app.repositories.expense_repo import ExpenseRepository
from app.repositories.person_repo import PersonRepository
from app.repositories.refund_repo import RefundRepository
from app.schemas.expense import (
    ExpenseCreate,
    ExpenseScheduleResponse,
    ExpenseUpdate,
    InstallmentScheduleItem,
    PersonShareScheduleItem,
)
from app.services.billing_engine import (
    ExternalRefundInput,
    InstallmentRef,
    SplitSpec,
    YearMonth,
    compute_external_refund_coverages,
    compute_installment_amount,
    compute_person_shares,
    effective_day_of_month,
    get_installment_index,
    payment_to_statement_period,
    resolve_first_payment_period,
)


class ExpenseService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.card_repo = CardRepository(db)
        self.person_repo = PersonRepository(db)
        self.expense_repo = ExpenseRepository(db)
        self.refund_repo = RefundRepository(db)

    def _validate_references(self, payload: ExpenseCreate) -> None:
        card = self.card_repo.get_by_id(payload.card_id)
        if card is None:
            raise EntityNotFoundError("Card", payload.card_id)

        person_ids = [s.person_id for s in payload.splits]
        found_persons = self.person_repo.get_by_ids(person_ids)
        if len(found_persons) != len(person_ids):
            found_set = {p.id for p in found_persons}
            missing = next(pid for pid in person_ids if pid not in found_set)
            raise EntityNotFoundError("Person", missing)

    def list_expenses(
        self,
        *,
        card_id: uuid.UUID | None = None,
        person_id: uuid.UUID | None = None,
        date_from: date | None = None,
        date_to: date | None = None,
        active_in_period: str | None = None,
    ) -> list[Expense]:
        expenses = self.expense_repo.list_expenses(
            card_id=card_id,
            person_id=person_id,
            date_from=date_from,
            date_to=date_to,
        )
        if active_in_period is None:
            return expenses

        target_ym = YearMonth.parse(active_in_period)
        active: list[Expense] = []
        for exp in expenses:
            first_payment = resolve_first_payment_period(
                purchase_date=exp.purchase_date,
                closing_day=exp.card.closing_day,
                due_day=exp.card.due_day,
                first_billing_override=exp.first_billing_override,
            )
            k = get_installment_index(first_payment, target_ym)
            if 1 <= k <= exp.installments_count:
                active.append(exp)
        return active

    def get_expense(self, expense_id: uuid.UUID) -> Expense:
        expense = self.expense_repo.get_by_id(expense_id)
        if expense is None:
            raise EntityNotFoundError("Expense", expense_id)
        return expense

    def create_expense(self, payload: ExpenseCreate) -> Expense:
        self._validate_references(payload)
        return self.expense_repo.create(payload)

    def update_expense(self, expense_id: uuid.UUID, payload: ExpenseUpdate) -> Expense:
        expense = self.get_expense(expense_id)
        self._validate_references(payload)
        refunded_amount = self.refund_repo.sum_amount_by_expense(expense_id)
        if payload.total_amount < refunded_amount:
            raise DomainError(
                "total_amount cannot be lower than the amount already refunded "
                f"for this expense ({refunded_amount}).",
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            )
        return self.expense_repo.update(expense, payload)

    def delete_expense(self, expense_id: uuid.UUID) -> None:
        expense = self.get_expense(expense_id)
        try:
            self.expense_repo.delete(expense)
        except IntegrityError as exc:
            self.db.rollback()
            raise ConflictError(
                "Cannot delete expense because it has associated refunds."
            ) from exc

    def build_schedule(self, expense_id: uuid.UUID) -> ExpenseScheduleResponse:
        expense = self.get_expense(expense_id)
        card = expense.card

        first_payment = resolve_first_payment_period(
            purchase_date=expense.purchase_date,
            closing_day=card.closing_day,
            due_day=card.due_day,
            first_billing_override=expense.first_billing_override,
        )
        split_specs = [
            SplitSpec(
                person_id=s.person_id,
                person_name=s.person.name,
                split_type=s.split_type,
                percentage=s.percentage,
                fixed_amount=s.fixed_amount,
            )
            for s in expense.splits
        ]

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

        external_refunds = self.refund_repo.list_refunds(
            expense_id=expense.id,
            destination=RefundDestinationEnum.EXTERNAL,
        )
        coverage_by_period: dict[YearMonth, Decimal] = defaultdict(lambda: Decimal("0"))
        if external_refunds:
            coverage_results = compute_external_refund_coverages(
                refunds=[
                    ExternalRefundInput(
                        refund_id=refund.id,
                        amount=refund.amount,
                        refund_date=refund.refund_date,
                    )
                    for refund in external_refunds
                ],
                installments=installments,
                currency=card.currency,
            )
            for result in coverage_results.values():
                for coverage in result.coverage:
                    coverage_by_period[coverage.period] += coverage.amount

        schedule_items: list[InstallmentScheduleItem] = []
        for k, installment in enumerate(installments, start=1):
            payment_ym = installment.period
            statement_ym = payment_to_statement_period(
                payment_ym, card.closing_day, card.due_day
            )
            closing_date = effective_day_of_month(
                statement_ym.year,
                statement_ym.month,
                card.closing_day,
            )
            inst_amount = installment.amount
            external_applied = coverage_by_period.get(payment_ym, Decimal("0"))
            shares = compute_person_shares(
                installment_amount=inst_amount,
                total_amount=expense.total_amount,
                splits=split_specs,
                currency=card.currency,
            )

            schedule_items.append(
                InstallmentScheduleItem(
                    installment_number=k,
                    installments_count=expense.installments_count,
                    installment_label=f"{k}/{expense.installments_count}",
                    statement_period=str(statement_ym),
                    payment_period=str(payment_ym),
                    closing_date=closing_date,
                    due_date=installment.due_date,
                    installment_amount=inst_amount,
                    external_refund_applied=-external_applied,
                    net_amount=inst_amount - external_applied,
                    person_shares=[
                        PersonShareScheduleItem(
                            person_id=sh.person_id,
                            person_name=sh.person_name,
                            amount=sh.amount,
                        )
                        for sh in shares
                    ],
                )
            )

        return ExpenseScheduleResponse(
            expense_id=expense.id,
            description=expense.description,
            card_id=card.id,
            card_name=card.name,
            currency=card.currency.value,
            total_amount=expense.total_amount,
            installments_count=expense.installments_count,
            schedule=schedule_items,
        )
