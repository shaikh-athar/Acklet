# Acklet Code Execution Worker (Phase 2)

Isolated RabbitMQ consumer that forwards compilation/execution jobs from `code-exec-requests`
to **Judge0 CE** (`JUDGE0_URL`) with strict CPU, memory, and network-disabled sandbox limits,
then publishes results back to `code-exec-results`.

> **Security:** User code NEVER executes on the Spring Boot app server or inside this worker container.

## Local Startup (Optional Sandbox)

1. Start Judge0 CE (or point `JUDGE0_URL` to your isolated Judge0 instance):
   ```bash
   docker compose -f docker-compose.judge0.yml up -d
   ```
2. Export environment variables for Spring Boot & worker:
   ```bash
   export JUDGE0_URL=http://127.0.0.1:2358
   export RABBITMQ_URL=amqp://guest:guest@127.0.0.1:5672
   ```
3. Run the worker:
   ```bash
   node worker.mjs
   ```
