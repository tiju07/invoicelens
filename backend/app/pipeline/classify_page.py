"""Page roles for multi-page uploads. A heuristic is enough here: page 1 is the invoice, later
pages with real content are continuations, near-blank pages (terms, separators) are skipped.
ponytail: ink-ratio heuristic; swap in the fast model if real uploads include unrelated pages.
"""

import numpy as np
from PIL import Image

from app.models import PageKind

BLANK_INK_RATIO = 0.004


def classify(page_no: int, image: Image.Image) -> PageKind:
    if page_no == 1:
        return PageKind.invoice
    small = image.convert("L").resize((300, 424))
    ink = float((np.asarray(small) < 140).mean())
    return PageKind.other if ink < BLANK_INK_RATIO else PageKind.continuation
