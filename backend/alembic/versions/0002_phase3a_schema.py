"""phase3a reconciliation schema

Revision ID: 9a3b7c2d4e1f
Revises: 4c81f1b177c4
Create Date: 2026-12-27
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "9a3b7c2d4e1f"
down_revision: Union[str, Sequence[str], None] = "4c81f1b177c4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "reconciliation_runs",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("owner_id", sa.String(length=36), nullable=False),
        sa.Column("bank_document_id", sa.String(length=36), nullable=False),
        sa.Column("upi_document_id", sa.String(length=36), nullable=False),
        sa.Column("window_days", sa.Integer(), nullable=False),
        sa.Column("refund_window_days", sa.Integer(), nullable=False),
        sa.Column("ruleset_version", sa.String(length=32), nullable=False),
        sa.Column("stats_json", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["bank_document_id"], ["documents.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["owner_id"], ["owners.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["upi_document_id"], ["documents.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    for column in ("owner_id", "bank_document_id", "upi_document_id"):
        op.create_index(
            op.f(f"ix_reconciliation_runs_{column}"), "reconciliation_runs", [column]
        )

    op.create_table(
        "match_groups",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("owner_id", sa.String(length=36), nullable=False),
        sa.Column("run_id", sa.String(length=36), nullable=False),
        sa.Column("type", sa.String(length=32), nullable=False),
        sa.Column("rule_id", sa.String(length=16), nullable=True),
        sa.Column("rule_version", sa.String(length=32), nullable=True),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("reason_code", sa.String(length=16), nullable=True),
        sa.Column("score", sa.Integer(), nullable=True),
        sa.Column("explanation", sa.Text(), nullable=False),
        sa.Column("calc_json", sa.JSON(), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("decided_at", sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(["owner_id"], ["owners.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["run_id"], ["reconciliation_runs.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    for column in ("owner_id", "run_id", "type", "status", "reason_code"):
        op.create_index(op.f(f"ix_match_groups_{column}"), "match_groups", [column])

    op.create_table(
        "group_members",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("owner_id", sa.String(length=36), nullable=False),
        sa.Column("group_id", sa.String(length=36), nullable=False),
        sa.Column("transaction_id", sa.String(length=36), nullable=False),
        sa.Column("side", sa.String(length=16), nullable=False),
        sa.Column("role", sa.String(length=16), nullable=False),
        sa.ForeignKeyConstraint(["group_id"], ["match_groups.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["owner_id"], ["owners.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["transaction_id"], ["transactions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("group_id", "transaction_id", name="uq_group_member"),
    )
    for column in ("owner_id", "group_id", "transaction_id"):
        op.create_index(op.f(f"ix_group_members_{column}"), "group_members", [column])

    op.create_table(
        "evidence",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("owner_id", sa.String(length=36), nullable=False),
        sa.Column("group_id", sa.String(length=36), nullable=False),
        sa.Column("transaction_id", sa.String(length=36), nullable=True),
        sa.Column("side", sa.String(length=16), nullable=False),
        sa.Column("quote", sa.Text(), nullable=False),
        sa.Column("rule_explanation", sa.Text(), nullable=False),
        sa.Column("calculation_json", sa.JSON(), nullable=False),
        sa.ForeignKeyConstraint(["group_id"], ["match_groups.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["owner_id"], ["owners.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["transaction_id"], ["transactions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    for column in ("owner_id", "group_id"):
        op.create_index(op.f(f"ix_evidence_{column}"), "evidence", [column])

    op.create_table(
        "fee_findings",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("owner_id", sa.String(length=36), nullable=False),
        sa.Column("run_id", sa.String(length=36), nullable=False),
        sa.Column("transaction_id", sa.String(length=36), nullable=False),
        sa.Column("fee_type", sa.String(length=64), nullable=False),
        sa.Column("rule_id", sa.String(length=16), nullable=True),
        sa.Column("detected_amount_paise", sa.BigInteger(), nullable=False),
        sa.Column("expected_gst_paise", sa.BigInteger(), nullable=True),
        sa.Column("linked_transaction_id", sa.String(length=36), nullable=True),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("explanation", sa.Text(), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["linked_transaction_id"], ["transactions.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["owner_id"], ["owners.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["run_id"], ["reconciliation_runs.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["transaction_id"], ["transactions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    for column in ("owner_id", "run_id", "transaction_id"):
        op.create_index(op.f(f"ix_fee_findings_{column}"), "fee_findings", [column])


def downgrade() -> None:
    for column in ("transaction_id", "run_id", "owner_id"):
        op.drop_index(op.f(f"ix_fee_findings_{column}"), table_name="fee_findings")
    op.drop_table("fee_findings")
    for column in ("group_id", "owner_id"):
        op.drop_index(op.f(f"ix_evidence_{column}"), table_name="evidence")
    op.drop_table("evidence")
    for column in ("transaction_id", "group_id", "owner_id"):
        op.drop_index(op.f(f"ix_group_members_{column}"), table_name="group_members")
    op.drop_table("group_members")
    for column in ("reason_code", "status", "type", "run_id", "owner_id"):
        op.drop_index(op.f(f"ix_match_groups_{column}"), table_name="match_groups")
    op.drop_table("match_groups")
    for column in ("upi_document_id", "bank_document_id", "owner_id"):
        op.drop_index(op.f(f"ix_reconciliation_runs_{column}"), table_name="reconciliation_runs")
    op.drop_table("reconciliation_runs")
