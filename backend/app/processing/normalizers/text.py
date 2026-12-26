"""N05/N08 text helpers: tokenization, counterparty/remarks, party normalization."""

from __future__ import annotations

import re
from dataclasses import dataclass

from app.schemas.common import Channel

_TOKEN_SPLIT = re.compile(r"[-/:|,\s;]+")
_LEGAL_SUFFIXES = (
    "PRIVATE LIMITED", "PVT LTD", "LIMITED", "LTD", "LLP", "INC",
)
_VPA_RE = re.compile(r"[A-Za-z0-9._*]+@[A-Za-z0-9]+(?:\.[A-Za-z0-9]+)*")
_IFSC_RE = re.compile(r"^[A-Z]{4}0[A-Z0-9]{6}$")
_DATE_TOKEN = re.compile(r"^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$")
_AMOUNT_TOKEN = re.compile(r"^[₹Rs\.INR\s]*\(?-?\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?\)?$")
_REF_LIKE = re.compile(r"^(?:\*{2,}\d{1,6}|\d{1,6}\*{2,}|\d{4,})$")
_RRN_RE = re.compile(r"^\d{12}$")
_UTR_RE = re.compile(r"^[A-Z0-9]{16,22}$")
_PARTIAL_MARKERS = re.compile(r"…|\.\.\.")


def tokenize(text: str) -> list[str]:
    return [t for t in _TOKEN_SPLIT.split(text.upper()) if t]


def normalize_party_key(name: str | None) -> str:
    if not name:
        return ""
    key = re.sub(r"[^A-Z0-9]+", " ", name.upper()).strip()
    key = re.sub(r"\s+", " ", key)
    for suffix in _LEGAL_SUFFIXES:
        if key == suffix or key.endswith(" " + suffix):
            key = key[: -len(suffix)].strip()
    return key


@dataclass
class PartyExtract:
    counterparty: str | None
    remarks: str | None
    vpa: str | None


def _is_special(seg: str, channel: Channel) -> bool:
    up = seg.upper()
    if up == channel.value:
        return True
    if _VPA_RE.fullmatch(up) and "*" not in up:
        return True
    if _IFSC_RE.match(up):
        return True
    if _DATE_TOKEN.match(up):
        return True
    if _AMOUNT_TOKEN.match(up):
        return True
    if _looks_like_ref(seg):
        return True
    return False


def _looks_like_ref(seg: str) -> bool:
    if _RRN_RE.match(seg):
        return True
    if _UTR_RE.match(seg) and re.search(r"[A-Z]", seg) and re.search(r"\d", seg):
        return True
    if _REF_LIKE.match(seg):
        return True
    if _PARTIAL_MARKERS.search(seg) and re.search(r"\d", seg):
        return True
    digits = re.sub(r"\D", "", seg)
    if 4 <= len(digits) <= 11 and not _DATE_TOKEN.match(seg):
        return True
    return False


def extract_bank_party(narration: str, channel: Channel) -> PartyExtract:
    """Extract counterparty/remarks from HDFC-style hyphen or slash narration.

    Grammar: CHANNEL-<name segments>-<VPA>-<bank code/IFSC>[--<ref>]-<remark...>
    Slash-delimited variant uses '/'. VPA/ref/IFSC/date/amount tokens are dropped
    from the name; remaining leading segments form the counterparty; trailing
    segments after the last special token form the remarks.
    """
    if not narration:
        return PartyExtract(None, None, None)

    text = narration.strip()
    delim = "/" if "/" in text and text.count("-") <= 1 else "-"
    segments = [s.strip() for s in text.split(delim) if s.strip()]

    vpa_match = _VPA_RE.search(text)
    vpa = vpa_match.group(0) if vpa_match else None

    special_indices = {i for i, seg in enumerate(segments) if _is_special(seg, channel)}

    # segments between the VPA and the ref/date/amount token are bank codes
    seg_upper = [seg.upper() for seg in segments]
    vpa_idx = seg_upper.index(vpa.upper()) if vpa and vpa.upper() in seg_upper else None
    ref_idx = None
    for i, seg in enumerate(segments):
        if _looks_like_ref(seg):
            ref_idx = i
            break
    if vpa_idx is not None and ref_idx is not None and ref_idx > vpa_idx:
        special_indices.update(range(vpa_idx + 1, ref_idx))

    # channel keyword (or first segment) is never part of the counterparty
    try:
        channel_idx = segments.index(channel.value)
    except ValueError:
        channel_idx = 0
    after_channel = range(channel_idx + 1, len(segments))
    special_after = sorted(i for i in special_indices if i > channel_idx)
    if special_after:
        first_special = special_after[0]
        name_idx = [i for i in after_channel if i < first_special]
        if not name_idx:
            name_idx = [
                i for i in after_channel
                if i < special_after[-1] and i not in special_indices
            ]
        last_special = special_after[-1]
        remark_idx = [i for i in after_channel if i > last_special]
    else:
        name_idx = list(after_channel)
        remark_idx = []
    counterparty = " ".join(segments[i] for i in name_idx).strip(" -") or None
    remarks = " ".join(segments[i] for i in remark_idx).strip(" -") or None
    if remarks and counterparty and remarks == counterparty:
        remarks = None

    return PartyExtract(counterparty=counterparty, remarks=remarks, vpa=vpa)
