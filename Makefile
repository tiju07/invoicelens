.DEFAULT_GOAL := help
COMPOSE := docker compose

help: ## List targets
	@grep -E '^[a-z0-9-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-10s %s\n", $$1, $$2}'

up: ## Build and start the full stack at http://localhost
	$(COMPOSE) up -d --build --wait

down: ## Stop the stack (keeps data volumes)
	$(COMPOSE) down

seed: ## Create the owner account from SEED_OWNER_EMAIL / SEED_OWNER_PASSWORD in .env
	$(COMPOSE) exec api python -m scripts.seed

test: ## Backend lint, types and tests; frontend lint, types and build
	cd backend && uv run ruff check . && uv run ruff format --check . && uv run mypy . && uv run pytest -q
	cd synth && uv run ruff check . && uv run ruff format --check . && uv run mypy . && uv run pytest -q
	cd evals && uv run ruff check . && uv run mypy . && uv run pytest -q
	cd frontend && pnpm lint && pnpm format:check && pnpm typecheck && pnpm test && pnpm build

synth: ## Generate the synthetic dataset into data/synth (fonts and Chromium download on first run)
	cd synth && uv run playwright install chromium && uv run python generate.py --out ../data/synth

e2e: ## Playwright (4 devices, axe) and Lighthouse CI against the running stack
	cd frontend && pnpm exec playwright install chromium webkit && pnpm e2e
	cd frontend && CHROME_PATH=$$(node -e "console.log(require('@playwright/test').chromium.executablePath())") pnpm lhci

eval-smoke: ## 50-document scoring smoke test on recorded responses (no network, no cost)
	cd evals && uv run python run.py --backend recorded --recorded fixtures/smoke.jsonl

samples: ## Rebuild the demo samples from data/synth (after `make synth`)
	cd backend && uv run python -m scripts.build_samples ../data/synth

dataset: ## Build the fine-tuning dataset from data/synth (NAME=synth-v1)
	cd evals && uv run python ../training/build_dataset.py --name $${NAME:-synth-v1}

train-smoke: ## Two training steps of a tiny model on CPU: checks the training code, costs nothing
	cd training && uv run python train.py configs/smoke-tiny.yaml --smoke

train-calibrate: ## Paid: ~10 GPU steps to measure throughput (CONFIG=configs/qwen35-2b-lora.yaml); prints the cap and asks
	cd training && uv run modal run modal_app.py --config $${CONFIG:-configs/qwen35-2b-lora.yaml} --action calibrate

train: ## Paid: full fine-tune; prints the estimate from measured throughput and asks first
	cd training && uv run modal run modal_app.py --config $${CONFIG:-configs/qwen35-2b-lora.yaml} --action train

train-merge: ## Paid (minutes): merge the adapter and quantise to FP8
	cd training && uv run modal run modal_app.py --config $${CONFIG:-configs/qwen35-2b-lora.yaml} --action merge

serve-deploy: ## Deploy the scale-to-zero vLLM endpoint on Modal (costs only while it serves)
	cd training && uv run modal deploy ../serving/modal_vllm.py

serve-bench: ## Paid: cold start, throughput at concurrency 1/4/16, p50/p95 -> evals/results/serving.json
	cd serving && uv run --project ../evals python bench.py

types: ## Regenerate the frontend API client and validation fixtures from the backend
	cd backend && uv run python -m scripts.export_openapi > ../frontend/lib/api/openapi.json
	cd backend && uv run python -m scripts.export_frontend_fixtures
	cd frontend && pnpm types

destroy: ## Stop production on DEPLOY_TARGET (user@host) and delete its volumes (asks first; see infra/DEPLOY.md)
	@test -n "$(DEPLOY_TARGET)" || (echo "set DEPLOY_TARGET=user@host" && exit 1)
	@printf "Delete the database, Redis and certificates on $(DEPLOY_TARGET)? Type the host to confirm: " && read ans && test "$$ans" = "$(DEPLOY_TARGET)"
	ssh $(DEPLOY_TARGET) 'cd invoicelens && docker compose --env-file .env --env-file release.env -f docker-compose.yml -f docker-compose.prod.yml --profile local down -v --rmi all'
	@echo "Done on the VM. The VM, the S3 bucket (uploads + backups), DNS and the Modal endpoint are"
	@echo "separate resources: remove them with the commands in infra/DEPLOY.md, section 'Tear down'."

.PHONY: help up down seed test synth samples e2e eval-smoke dataset train-smoke train-calibrate train train-merge serve-deploy serve-bench types destroy
