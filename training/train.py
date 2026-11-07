"""Fine-tune an open VLM on GST invoices with LoRA (bf16) or QLoRA (4-bit), via TRL's SFTTrainer.

    uv run python train.py configs/qwen35-2b-lora.yaml --data-root ../data
    modal run modal_app.py::train --config configs/qwen35-2b-lora.yaml   (on a rented GPU)

Logs loss and per-epoch field F1 (generated on a fixed validation subset, scored with the same
metrics as the benchmark) to MLflow. Early stopping on validation loss; fixed seed.
"""

import argparse
import json
import sys
import time
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

import torch
import yaml
from datasets import Dataset, Image, Sequence
from peft import LoraConfig
from transformers import (
    AutoModelForImageTextToText,
    AutoProcessor,
    BitsAndBytesConfig,
    EarlyStoppingCallback,
    TrainerCallback,
    set_seed,
)
from trl.trainer.sft_config import SFTConfig
from trl.trainer.sft_trainer import SFTTrainer

HERE = Path(__file__).resolve().parent
# Benchmark metrics live in evals/; they only need the backend's state-code table.
sys.path[:0] = [str(HERE.parent / "evals"), str(HERE.parent / "backend")]


@dataclass
class Config:
    name: str
    base_model: str
    dataset: str  # data/train/<dataset>
    qlora: bool = False
    lora_r: int = 16
    lora_alpha: int = 32
    lora_dropout: float = 0.05
    target_modules: str | list[str] = "all-linear"
    exclude_modules: str | None = None  # e.g. a regex for the vision tower
    epochs: float = 3
    batch_size: int = 2
    grad_accum: int = 8
    learning_rate: float = 1e-4
    warmup_ratio: float = 0.03
    max_length: int = 8192
    min_pixels: int = 256 * 28 * 28
    max_pixels: int = 1280 * 28 * 28
    seed: int = 1234
    early_stopping_patience: int = 1
    f1_eval_docs: int = 40
    max_train: int | None = None
    max_val: int | None = None
    gpu: str = "L40S"  # Modal GPU type; used by modal_app.py and the cost estimate
    extra: dict[str, Any] = field(default_factory=dict)

    @classmethod
    def load(cls, path: Path) -> "Config":
        return cls(**yaml.safe_load(path.read_text()))


def load_split(data_root: Path, dataset: str, split: str, limit: int | None) -> Dataset:
    rows = [json.loads(line) for line in (data_root / "train" / dataset / f"{split}.jsonl").open()]
    rows = rows[:limit] if limit else rows
    for r in rows:
        r["images"] = [str(data_root / p) for p in r["images"]]
        r.pop("source", None)
    ds = Dataset.from_list(rows)
    # Decode images lazily, batch by batch, inside TRL's vision collator.
    return ds.cast_column("images", Sequence(Image()))


class FieldF1Callback(TrainerCallback):
    """After each evaluation, generate on a fixed validation subset and log benchmark field F1."""

    def __init__(self, processor: Any, val: Dataset, n: int) -> None:
        self.processor = processor
        self.val = val.select(range(min(n, len(val))))

    def on_evaluate(self, args: Any, state: Any, control: Any, model: Any = None, **_: Any) -> None:
        from metrics import Aggregate, score_document

        if model is None or not state.is_world_process_zero:
            return
        agg = Aggregate()
        model.eval()
        for row in self.val:
            # Images ride inside the chat messages (transformers 5 chat templates load them).
            pending = iter(row["images"])
            messages = [
                {
                    **m,
                    "content": [
                        {"type": "image", "image": next(pending)} if c["type"] == "image" else c
                        for c in m["content"]
                    ],
                }
                for m in row["prompt"]
            ]
            inputs = self.processor.apply_chat_template(
                messages,
                add_generation_prompt=True,
                tokenize=True,
                return_dict=True,
                return_tensors="pt",
            ).to(model.device)
            with torch.no_grad():
                out = model.generate(**inputs, max_new_tokens=3072, do_sample=False)
            text = self.processor.decode(
                out[0, inputs["input_ids"].shape[1] :], skip_special_tokens=True
            )
            gold = json.loads(row["completion"][0]["content"][0]["text"])["invoice"]
            try:
                pred = json.loads(text)["invoice"]
            except (json.JSONDecodeError, KeyError, TypeError):
                pred = None
            agg.add(score_document(gold, pred), {})
        summary = agg.summary()
        metrics = {
            "val_field_f1": summary["field_f1"],
            "val_doc_exact_match": summary["doc_exact_match"] or 0.0,
        }
        state.log_history.append({**metrics, "epoch": state.epoch, "step": state.global_step})
        try:
            import mlflow

            if mlflow.active_run():
                mlflow.log_metrics(metrics, step=state.global_step)
        except ImportError:
            pass
        print(f"epoch {state.epoch}: {metrics}")
        model.train()


def main() -> None:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("config", type=Path)
    ap.add_argument("--data-root", type=Path, default=HERE.parent / "data")
    ap.add_argument("--output-root", type=Path, default=HERE.parent / "data" / "models")
    ap.add_argument("--smoke", action="store_true", help="tiny run on CPU to check the plumbing")
    ap.add_argument(
        "--calibrate", action="store_true", help="10 training steps to measure real samples/second"
    )
    args = ap.parse_args()
    cfg = Config.load(args.config)
    set_seed(cfg.seed)
    out = args.output_root / cfg.name

    # Qwen3-family processors bound the image area (in pixels) with size.shortest/longest_edge.
    processor = AutoProcessor.from_pretrained(
        cfg.base_model, size={"shortest_edge": cfg.min_pixels, "longest_edge": cfg.max_pixels}
    )
    use_cuda = torch.cuda.is_available()
    quant = (
        BitsAndBytesConfig(
            load_in_4bit=True,
            bnb_4bit_quant_type="nf4",
            bnb_4bit_compute_dtype=torch.bfloat16,
            bnb_4bit_use_double_quant=True,
        )
        if cfg.qlora
        else None
    )
    model = AutoModelForImageTextToText.from_pretrained(
        cfg.base_model,
        dtype=torch.bfloat16 if use_cuda else torch.float32,
        quantization_config=quant,
        device_map="auto" if use_cuda else None,
    )
    lora = LoraConfig(
        r=cfg.lora_r,
        lora_alpha=cfg.lora_alpha,
        lora_dropout=cfg.lora_dropout,
        target_modules=cfg.target_modules,
        exclude_modules=cfg.exclude_modules,
        task_type="CAUSAL_LM",
    )
    train = load_split(args.data_root, cfg.dataset, "train", 4 if args.smoke else cfg.max_train)
    val = load_split(args.data_root, cfg.dataset, "val", 2 if args.smoke else cfg.max_val)
    sft = SFTConfig(
        output_dir=str(out / "checkpoints"),
        num_train_epochs=1 if args.smoke else cfg.epochs,
        max_steps=2 if args.smoke else 10 if args.calibrate else -1,
        per_device_train_batch_size=cfg.batch_size,
        per_device_eval_batch_size=cfg.batch_size,
        gradient_accumulation_steps=1 if args.smoke else cfg.grad_accum,
        learning_rate=cfg.learning_rate,
        lr_scheduler_type="cosine",
        warmup_steps=cfg.warmup_ratio,  # a float below 1 is a ratio of total steps (transformers 5)
        bf16=use_cuda,
        gradient_checkpointing=use_cuda,
        logging_steps=1 if args.smoke else 10,
        eval_strategy="no" if args.calibrate else "steps" if args.smoke else "epoch",
        eval_steps=2 if args.smoke else 500,  # only used by the smoke run's step-based eval
        save_strategy="no" if args.calibrate else "steps" if args.smoke else "epoch",
        save_steps=2 if args.smoke else 500,
        save_total_limit=2,
        load_best_model_at_end=not args.calibrate,
        metric_for_best_model="eval_loss",
        greater_is_better=False,
        max_length=cfg.max_length,
        seed=cfg.seed,
        report_to=[] if args.smoke else ["mlflow"],
        run_name=cfg.name,
    )
    trainer = SFTTrainer(
        model=model,
        args=sft,
        train_dataset=train,
        eval_dataset=val,
        processing_class=processor,
        peft_config=lora,
        callbacks=[]
        if args.calibrate
        else [
            EarlyStoppingCallback(early_stopping_patience=cfg.early_stopping_patience),
            FieldF1Callback(processor, val, 1 if args.smoke else cfg.f1_eval_docs),
        ],
    )
    started = time.time()
    result = trainer.train()
    adapter = out / "adapter"
    trainer.save_model(str(adapter))
    processor.save_pretrained(str(adapter))
    summary = {
        "config": asdict(cfg),
        "train_runtime_s": round(time.time() - started, 1),
        "train_loss": result.training_loss,
        "train_samples_per_second": result.metrics.get("train_samples_per_second"),
        "history": trainer.state.log_history,
        "adapter": str(adapter),
    }
    (out / "run.json").write_text(json.dumps(summary, indent=1, default=str))
    print(json.dumps({k: v for k, v in summary.items() if k != "history"}, indent=1, default=str))


if __name__ == "__main__":
    main()
