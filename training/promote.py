"""Point the deployed vLLM endpoint at a model directory on the models volume (free, no GPU).

    uv run python promote.py qwen35-2b-lora-synth-v1/merged-fp8
    uv run python promote.py hf:Qwen/Qwen3.5-2B          # zero-shot pilot of a base model

The next cold start of serving/modal_vllm.py loads it. Run `modal app stop invoicelens-vllm` (or
wait for scale-to-zero) to force a reload now.
"""

import sys
import tempfile
from pathlib import Path

import modal


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    target = sys.argv[1].strip("/")
    vol = modal.Volume.from_name("invoicelens-models")
    # "hf:<repo>" (a base model for the zero-shot pilot) is downloaded by vLLM itself.
    if not target.startswith("hf:") and not vol.listdir(target):
        sys.exit(f"{target} is not on the invoicelens-models volume")
    with tempfile.TemporaryDirectory() as tmp:
        f = Path(tmp) / "active.txt"
        f.write_text(target + "\n")
        with vol.batch_upload(force=True) as batch:
            batch.put_file(f, "/active.txt")
    print(f"active model -> {target}")


if __name__ == "__main__":
    main()
