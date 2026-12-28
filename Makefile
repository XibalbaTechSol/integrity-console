.PHONY: help setup setup-frontend setup-backend test test-frontend test-backend lint build check check-pins

help: ## Show available targets
	@grep -E '^[a-zA-Z0-9-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  %-18s %s\n", $$1, $$2}'

setup: setup-frontend setup-backend ## Install frontend + backend dependencies

setup-frontend: ## Install frontend dependencies
	cd console && npm ci --legacy-peer-deps

setup-backend: ## Install backend dependencies (uv)
	cd backend && uv sync

test: test-frontend test-backend ## Run frontend + backend suites (backend needs Postgres on :5435 or TEST_DATABASE_URL)

test-frontend: ## Frontend tests (vitest)
	cd console && npm test

test-backend: ## Backend tests (pytest)
	cd backend && uv run pytest

lint: ## ESLint the frontend + Ruff the Python (backend env)
	cd console && npm run lint
	cd backend && uv run ruff check ..

build: ## Build the frontend
	cd console && npm run build

check: lint test build ## CI-equivalent local gate (lint + tests + build)

check-pins: ## Verify shared dependency pins agree across this repo
	python3 scripts/check_pins.py
