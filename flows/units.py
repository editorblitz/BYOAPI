"""
Units for flow quantities.

Entropic returns scheduled quantities and capacities in Dth (the same thing
as MMBtu) whatever unit the pipeline posted in; a row's `original_unit` only
records what the operator used. (Checked 2026-12-09 on a full gas day: rows
posted in Mdth, e3m3, MMCF and TJ all carry Dth-scale numbers.) So the flows
layer stores and computes in Dth and converts only for display.

Converting energy to volume needs a heat content, which is an assumption
rather than data. Anything shown in a volume unit should show the figure used.
"""

BASE_UNIT = 'Dth'

# Dth per Mcf. A typical US pipeline-quality figure; tools let the user change it.
DEFAULT_HEAT_CONTENT = 1.037

# Display units a tool can offer. 'needs_heat_content' marks the volume units.
DISPLAY_UNITS = {
    'dth': {'label': 'Dth', 'needs_heat_content': False},
    'mdth': {'label': 'MDth', 'needs_heat_content': False},
    'bcfd': {'label': 'Bcf/d', 'needs_heat_content': True},
}


def from_dth(quantity, unit: str, heat_content: float = DEFAULT_HEAT_CONTENT):
    """Convert a daily Dth quantity to a display unit. None stays None."""
    if quantity is None:
        return None
    if unit == 'dth':
        return quantity
    if unit == 'mdth':
        return quantity / 1_000
    if unit == 'bcfd':
        if not heat_content or heat_content <= 0:
            raise ValueError("heat content must be positive")
        return quantity / (heat_content * 1_000_000)
    raise ValueError(f"unknown unit: {unit}")
