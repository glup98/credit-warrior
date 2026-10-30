"""add_refunds

Revision ID: d4f1a9c2b7e3
Revises: c7b8d2e4f01a
Create Date: 2026-10-30 15:05:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "d4f1a9c2b7e3"
down_revision: str | None = "c7b8d2e4f01a"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "refunds",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("card_id", sa.Uuid(), nullable=False),
        sa.Column("expense_id", sa.Uuid(), nullable=True),
        sa.Column("amount", sa.Numeric(precision=14, scale=2), nullable=False),
        sa.Column("refund_date", sa.Date(), nullable=False),
        sa.Column(
            "destination",
            sa.Enum("CARD", "EXTERNAL", name="refund_destination_enum"),
            nullable=False,
        ),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("amount > 0", name="ck_refunds_amount_positive"),
        sa.ForeignKeyConstraint(["card_id"], ["cards.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["expense_id"], ["expenses.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_refunds_card_id_refund_date",
        "refunds",
        ["card_id", "refund_date"],
        unique=False,
    )
    op.create_index(
        "ix_refunds_expense_id_refund_date",
        "refunds",
        ["expense_id", "refund_date"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_refunds_expense_id_refund_date", table_name="refunds")
    op.drop_index("ix_refunds_card_id_refund_date", table_name="refunds")
    op.drop_table("refunds")
    sa.Enum(name="refund_destination_enum").drop(op.get_bind(), checkfirst=True)
