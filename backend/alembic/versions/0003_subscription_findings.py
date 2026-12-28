"""subscription findings schema

Revision ID: 7f2a1b3c4d5e
Revises: 9a3b7c2d4e1f
Create Date: 2026-12-28
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "7f2a1b3c4d5e"
down_revision: Union[str, Sequence[str], None] = "9a3b7c2d4e1f"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "subscription_findings",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("owner_id", sa.String(length=36), nullable=False),
        sa.Column("run_id", sa.String(length=36), nullable=False),
        sa.Column("transaction_id", sa.String(length=36), nullable=False),
        sa.Column("subscription_type", sa.String(length=64), nullable=False),
        sa.Column("rule_id", sa.String(length=16), nullable=True),
        sa.Column("matched_pattern", sa.String(length=64), nullable=True),
        sa.Column("occurrence_count", sa.Integer(), nullable=False),
        sa.Column("first_date", sa.Date(), nullable=True),
        sa.Column("last_date", sa.Date(), nullable=True),
        sa.Column("avg_gap_days", sa.Integer(), nullable=False),
        sa.Column("avg_amount_paise", sa.BigInteger(), nullable=False),
        sa.Column("total_paise", sa.BigInteger(), nullable=False),
        sa.Column("monthly_paise", sa.BigInteger(), nullable=False),
        sa.Column("annual_paise", sa.BigInteger(), nullable=False),
        sa.Column("member_transaction_ids", sa.JSON(), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("explanation", sa.Text(), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["owner_id"], ["owners.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["run_id"], ["reconciliation_runs.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["transaction_id"], ["transactions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    for column in ("owner_id", "run_id", "transaction_id", "subscription_type"):
        op.create_index(
            op.f(f"ix_subscription_findings_{column}"),
            "subscription_findings",
            [column],
        )


def downgrade() -> None:
    for column in ("subscription_type", "transaction_id", "run_id", "owner_id"):
        op.drop_index(op.f(f"ix_subscription_findings_{column}"), table_name="subscription_findings")
    op.drop_table("subscription_findings")
