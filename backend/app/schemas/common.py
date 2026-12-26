"""Shared domain enums used by processing and analysis layers."""

from enum import StrEnum


class Direction(StrEnum):
    debit = "debit"
    credit = "credit"


class Channel(StrEnum):
    UPI = "UPI"
    NEFT = "NEFT"
    IMPS = "IMPS"
    RTGS = "RTGS"
    POS = "POS"
    ATM = "ATM"
    CARD = "CARD"
    ACH = "ACH"
    BILLPAY = "BILLPAY"
    CHARGE = "CHARGE"
    INTEREST = "INTEREST"
    CASH = "CASH"
    OTHER = "OTHER"


class RefQuality(StrEnum):
    full = "full"
    partial = "partial"
    masked = "masked"
    none = "none"


class AppStatus(StrEnum):
    success = "success"
    failed = "failed"
    pending = "pending"


class TxnType(StrEnum):
    payment = "payment"
    refund = "refund"
    self_transfer = "self_transfer"
    other = "other"


class SourceSide(StrEnum):
    bank = "bank"
    upi = "upi"


class DocKind(StrEnum):
    bank_statement = "bank_statement"
    upi_report = "upi_report"


class CheckSeverity(StrEnum):
    error = "error"
    warn = "warn"


class RowStatus(StrEnum):
    ok = "ok"
    flagged = "flagged"
