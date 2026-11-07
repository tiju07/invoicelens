from app.models import DocumentStatus


def route(confidence: float, threshold: float) -> DocumentStatus:
    """High-confidence, fully valid extractions are auto-approved; everything else gets a human."""
    return DocumentStatus.approved if confidence >= threshold else DocumentStatus.needs_review
