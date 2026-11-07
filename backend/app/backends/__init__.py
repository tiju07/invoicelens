from app.backends.base import BackendUnavailableError, ExtractionBackend
from app.config import BACKENDS


def get_backend(name: str) -> ExtractionBackend:
    """Instantiate a backend by name; raises BackendUnavailableError if it isn't configured."""
    if name not in BACKENDS:
        raise BackendUnavailableError(f"Unknown backend {name!r}")
    if name == "fake":
        from app.backends.fake import FakeBackend

        return FakeBackend()
    if name == "anthropic_vlm":
        from app.backends.anthropic_vlm import AnthropicVLM

        return AnthropicVLM()
    if name == "azure_openai_vlm":
        from app.backends.azure_openai_vlm import AzureOpenAIVLM

        return AzureOpenAIVLM()
    if name == "ocr_llm":
        from app.backends.ocr_llm import OcrLLM

        return OcrLLM()
    if name == "vllm_vlm":
        from app.backends.vllm_vlm import VllmVLM

        return VllmVLM()
    raise BackendUnavailableError(f"Backend {name!r} is not available")
