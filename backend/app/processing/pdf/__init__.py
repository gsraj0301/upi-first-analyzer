"""PDF statement parsing adapters (HDFC bank statements and GPay reports)."""

from app.processing.pdf.gpay import parse_gpay_pdf
from app.processing.pdf.hdfc import parse_hdfc_pdf
from app.processing.pdf.reader import open_statement_pdf

__all__ = ["open_statement_pdf", "parse_gpay_pdf", "parse_hdfc_pdf"]
