.PHONY: help demo

help:
	@echo "make demo — запустить локальную Kuda с двумя готовыми кругами"

demo:
	docker compose -f compose.yaml up -d --build --wait
	docker compose -f compose.yaml exec -T db sh -ec 'psql -X -v ON_ERROR_STOP=1 -1 -U "$$POSTGRES_USER" -d "$$POSTGRES_DB" -f -' < db/demo.sql
	@addr=$$(docker compose -f compose.yaml port frontend 80) && \
		echo "Илья   http://localhost:$${addr##*:}/   ilya / IlyaDemo2026" && \
		echo "Аня    http://$$addr/   anya_demo / KudaDemo2026"
