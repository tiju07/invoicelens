"""Run training on Modal's per-second GPUs. Every paid step prints its cost first and asks.

    modal run modal_app.py --config configs/qwen35-2b-lora.yaml --action calibrate  # ~10 steps
    modal run modal_app.py --config configs/qwen35-2b-lora.yaml --action train      # full run
    modal run modal_app.py --config configs/qwen35-2b-lora.yaml --action merge      # + FP8

Why calibrate first: the full-run estimate uses the throughput *measured* on the real GPU, model
and data (samples/second), never a guessed number. Calibration itself is bounded by its timeout.
Needs `modal token new` (or MODAL_TOKEN_ID/SECRET). Plain-SSH alternative: see runpod.md.
"""

import json
import os
import sys
from pathlib import Path, PurePosixPath

import modal
import yaml

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent

# Official list prices per GPU-second: https://modal.com/pricing (read 2026-11-07).
GPU_USD_PER_S = {
    "H100": 0.001097,
    "A100-80GB": 0.000694,
    "A100-40GB": 0.000583,
    "L40S": 0.000542,
    "A10": 0.000306,
    "L4": 0.000222,
    "T4": 0.000164,
}
CALIBRATE_TIMEOUT_S = 20 * 60
TRAIN_TIMEOUT_S = 12 * 60 * 60

image = (
    modal.Image.from_registry("nvidia/cuda:12.9.0-devel-ubuntu22.04", add_python="3.12")
    .entrypoint([])
    .uv_pip_install(
        "torch==2.15.0",
        "torchvision==0.29.2",
        "transformers==5.22.2",
        "peft==0.21.2",
        "trl==1.17.1",
        "accelerate",
        "datasets",
        "bitsandbytes",
        "llmcompressor==0.15.0",
        "mlflow",
        "pyyaml",
        "pillow",
        "rapidfuzz",
        "scipy",
    )
    .env(
        {"HF_HUB_ENABLE_HF_TRANSFER": "0", "PYTHONPATH": "/root/training:/root/evals:/root/backend"}
    )
    # Code: the trainer, the benchmark metrics and the one backend table they import.
    .add_local_dir(HERE, "/root/training", ignore=["configs/smoke*", "**/__pycache__"])
    .add_local_file(ROOT / "evals" / "metrics.py", "/root/evals/metrics.py")
    .add_local_file(ROOT / "backend" / "app" / "__init__.py", "/root/backend/app/__init__.py")
    .add_local_file(
        ROOT / "backend" / "app" / "validators" / "__init__.py",
        "/root/backend/app/validators/__init__.py",
    )
    .add_local_file(
        ROOT / "backend" / "app" / "validators" / "state_codes.py",
        "/root/backend/app/validators/state_codes.py",
    )
)
data_vol = modal.Volume.from_name("invoicelens-data", create_if_missing=True)
models_vol = modal.Volume.from_name("invoicelens-models", create_if_missing=True)
hf_cache = modal.Volume.from_name("huggingface-cache", create_if_missing=True)
VOLUMES: dict[str | PurePosixPath, modal.Volume | modal.CloudBucketMount] = {
    "/data": data_vol,
    "/models": models_vol,
    "/root/.cache/huggingface": hf_cache,
}
app = modal.App("invoicelens-training")


@app.function(image=image, gpu="L40S", volumes=VOLUMES, timeout=TRAIN_TIMEOUT_S)
def train_remote(config_path: str, extra: list[str]) -> dict[str, object]:
    """GPU type and timeout are set per call with .with_options() from the config."""
    sys.argv = ["train.py", config_path, "--data-root", "/data", "--output-root", "/models", *extra]
    import train

    train.main()
    models_vol.commit()
    cfg = yaml.safe_load(Path(config_path).read_text())
    result: dict[str, object] = json.loads(Path(f"/models/{cfg['name']}/run.json").read_text())
    return result


@app.function(image=image, gpu="L40S", volumes=VOLUMES, timeout=2 * 60 * 60)
def merge(config_path: str, fp8: bool) -> None:
    sys.argv = [
        "merge_quantize.py",
        config_path,
        "--output-root",
        "/models",
        *(["--fp8"] if fp8 else []),
    ]
    import merge_quantize

    merge_quantize.main()
    models_vol.commit()


def _upload_dataset(dataset: str) -> None:
    """Upload the dataset JSONL and exactly the images it references (skips existing files)."""
    local = ROOT / "data" / "train" / dataset
    rows = [
        json.loads(line) for split in ("train", "val") for line in (local / f"{split}.jsonl").open()
    ]
    paths = sorted({p for r in rows for p in r["images"]})
    existing = {e.path.lstrip("/") for e in data_vol.listdir("/", recursive=True)}
    with data_vol.batch_upload(force=True) as batch:
        for split in ("train", "val"):
            batch.put_file(local / f"{split}.jsonl", f"/train/{dataset}/{split}.jsonl")
        for p in paths:
            if p not in existing:
                batch.put_file(ROOT / "data" / p, f"/{p}")
    print(f"dataset {dataset}: {len(rows)} records, {len(paths)} images on the data volume")


def _env() -> dict[str, str | None]:
    # Only what the trainer needs crosses to Modal; the app's API keys never do. The compose MLflow
    # is not reachable from the GPU box, so runs default to a file store on the models volume
    # (download it and point `mlflow ui` at it, or set MLFLOW_TRACKING_URI to a reachable server).
    return {
        "MLFLOW_TRACKING_URI": os.environ.get("MLFLOW_TRACKING_URI_REMOTE", "file:/models/mlruns")
    }


def _confirm(message: str, yes: bool) -> None:
    print(message)
    if not yes and input("Proceed? This spends money on Modal. [y/N] ").strip().lower() != "y":
        sys.exit("Cancelled.")


@app.local_entrypoint()
def main(config: str, action: str = "train", yes: bool = False) -> None:
    cfg = yaml.safe_load((HERE / config).read_text())
    gpu = cfg["gpu"]
    price = GPU_USD_PER_S[gpu]
    remote_cfg = f"/root/training/{config}"
    calib_file = ROOT / "data" / "models" / cfg["name"] / "calibration.json"

    if action == "calibrate":
        cap = CALIBRATE_TIMEOUT_S * price
        _confirm(
            f"Calibration on 1x {gpu} at ${price * 3600:.2f}/h: at most ${cap:.2f} (stops after 10 steps or {CALIBRATE_TIMEOUT_S // 60} min).",
            yes,
        )
        _upload_dataset(cfg["dataset"])
        result = train_remote.with_options(gpu=gpu, timeout=CALIBRATE_TIMEOUT_S, env=_env()).remote(
            remote_cfg, ["--calibrate"]
        )
        calib_file.parent.mkdir(parents=True, exist_ok=True)
        calib_file.write_text(json.dumps(result, indent=1, default=str))
        print(f"measured {result.get('train_samples_per_second')} samples/s -> {calib_file}")
        return

    if action == "train":
        if not calib_file.exists():
            sys.exit(
                f"Run --action calibrate first: the estimate needs measured throughput ({calib_file})."
            )
        sps = float(json.loads(calib_file.read_text())["train_samples_per_second"])
        n_train = int(
            json.loads((ROOT / "data" / "train" / cfg["dataset"] / "dataset.json").read_text())[
                "n_train"
            ]
        )
        hours = n_train * float(cfg.get("epochs", 3)) / sps / 3600
        # Per-epoch validation generation and model download add overhead; quote a range.
        lo, hi = hours * price * 3600 * 1.1, hours * price * 3600 * 1.5
        _confirm(
            f"Training {cfg['name']} on 1x {gpu}: {n_train} samples x {cfg.get('epochs', 3)} epochs at the measured "
            f"{sps:.2f} samples/s = {hours:.1f} GPU-hours. Estimated cost ${lo:.2f}-${hi:.2f} "
            f"(price ${price * 3600:.2f}/h from modal.com/pricing). Hard stop at {TRAIN_TIMEOUT_S // 3600} h "
            f"= ${TRAIN_TIMEOUT_S * price:.2f}.",
            yes,
        )
        _upload_dataset(cfg["dataset"])
        result = train_remote.with_options(gpu=gpu, timeout=TRAIN_TIMEOUT_S, env=_env()).remote(
            remote_cfg, []
        )
        out = ROOT / "data" / "models" / cfg["name"] / "run.json"
        out.write_text(json.dumps(result, indent=1, default=str))
        print(f"done: {out}")
        return

    if action == "merge":
        _confirm(
            f"Merge + FP8 quantise on 1x L40S: typically minutes, hard stop 2 h = ${2 * 3600 * GPU_USD_PER_S['L40S']:.2f}.",
            yes,
        )
        merge.remote(remote_cfg, True)
        return
    sys.exit(f"unknown action {action!r}; use calibrate, train or merge")
