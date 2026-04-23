# WS-D-27 — minimal self-host entrypoint (Docker Compose).
.PHONY: selfhost
selfhost:
	docker compose up --build -d
