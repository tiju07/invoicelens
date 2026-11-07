"""Record training artefacts in the database so the Models page shows them.

    uv run python -m scripts.register dataset ../data/train/synth-v1/dataset.json
    uv run python -m scripts.register model ../data/models/qwen35-2b-lora-synth-v1/run.json \
        --quantization fp8 --eval ../evals/runs/<run>/summary.json

Run inside the api container (`docker compose exec api ...`) or with DATABASE_URL pointing at it.
"""

import argparse
import asyncio
import json
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from app.config import get_settings
from app.models import DatasetVersion, ModelVersion


async def register_dataset(db: AsyncSession, meta: dict[str, Any]) -> None:
    db.add(
        DatasetVersion(
            **{
                k: meta[k]
                for k in ("name", "n_train", "n_val", "n_test", "manifest_sha", "source_breakdown")
            }
        )
    )
    await db.commit()
    print(f"dataset {meta['name']} registered")


async def register_model(
    db: AsyncSession,
    run: dict[str, Any],
    quantization: str | None,
    evaluation: dict[str, Any] | None,
) -> None:
    cfg = run["config"]
    dataset = await db.scalar(select(DatasetVersion).where(DatasetVersion.name == cfg["dataset"]))
    overall = (evaluation or {}).get("results", {}).get("all") if evaluation else None
    db.add(
        ModelVersion(
            base_model=cfg["base_model"],
            adapter_uri=f"modal://invoicelens-models/{cfg['name']}/adapter",
            quantization=quantization,
            dataset_version_id=dataset.id if dataset else None,
            mlflow_run_id=run.get("mlflow_run_id"),
            eval={k: v for k, v in (overall or {}).items() if not k.startswith("per_")} or None,
            is_active=False,
        )
    )
    await db.commit()
    print(f"model {cfg['name']} registered")


async def main() -> None:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("kind", choices=["dataset", "model"])
    ap.add_argument("path", type=Path)
    ap.add_argument("--quantization")
    ap.add_argument("--eval", type=Path)
    args = ap.parse_args()
    engine = create_async_engine(get_settings().database_url)
    async with AsyncSession(engine) as db:
        data = json.loads(args.path.read_text())
        if args.kind == "dataset":
            await register_dataset(db, data)
        else:
            evaluation = json.loads(args.eval.read_text()) if args.eval else None
            await register_model(db, data, args.quantization, evaluation)
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
