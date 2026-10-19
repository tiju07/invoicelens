.DEFAULT_GOAL := help
COMPOSE := docker compose

help: ## List targets
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-10s %s\n", $$1, $$2}'

up: ## Build and start the full stack at http://localhost
	$(COMPOSE) up -d --build --wait

down: ## Stop the stack (keeps data volumes)
	$(COMPOSE) down

seed: ## Create the owner account from SEED_OWNER_EMAIL / SEED_OWNER_PASSWORD in .env
	$(COMPOSE) exec api python -m scripts.seed

test: ## Backend lint, types and tests; frontend lint, types and build
	cd backend && uv run ruff check . && uv run ruff format --check . && uv run mypy . && uv run pytest -q
	cd synth && uv run ruff check . && uv run ruff format --check . && uv run mypy . && uv run pytest -q
	cd frontend && pnpm lint && pnpm format:check && pnpm typecheck && pnpm build

synth: ## Generate the synthetic dataset into data/synth (fonts and Chromium download on first run)
	cd synth && uv run playwright install chromium && uv run python generate.py --out ../data/synth

types: ## Regenerate the frontend API client from the backend OpenAPI schema
	cd backend && uv run python -m scripts.export_openapi > ../frontend/lib/api/openapi.json
	cd frontend && pnpm types

.PHONY: help up down seed test synth types
