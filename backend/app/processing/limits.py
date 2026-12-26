"""Processing caps and limits (SPEC.md §6.2/FR-11, RULES.md V08)."""

MAX_FILE_BYTES = 10 * 1024 * 1024
MAX_ROWS = 5_000
MAX_PDF_PAGES = 200
MAX_RAW_ROWS = 20_000  # safety ceiling before header detection

DEFAULT_SANITY_YEAR = 2026
