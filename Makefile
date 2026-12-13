.PHONY: install run test lint migrate docker-up docker-down

install:
	python3 -m venv .venv
	.venv/bin/pip install -r requirements.txt

run:
	.venv/bin/uvicorn app.main:app --reload

test:
	.venv/bin/pytest -q

lint:
	.venv/bin/ruff check .

migrate:
	.venv/bin/alembic upgrade head

docker-up:
	docker compose up --build

docker-down:
	docker compose down
