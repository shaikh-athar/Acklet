// backend/code-exec-worker/worker.mjs
// Isolated RabbitMQ -> Judge0 CE bridge. Zero host code execution.
import amqplib from 'amqplib';

const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://guest:guest@127.0.0.1:5672';
const JUDGE0_URL = (process.env.JUDGE0_URL || '').replace(/\/+$/, '');
const JUDGE0_API_KEY = process.env.JUDGE0_API_KEY || '';
const EXCHANGE = 'cc.exec';
const REQUEST_QUEUE = 'code-exec-requests';
const RESULT_QUEUE = 'code-exec-results';

if (!JUDGE0_URL) {
  console.error('[code-exec-worker] JUDGE0_URL is required. Refusing to start without an isolated sandbox.');
  process.exit(1);
}

async function runInJudge0(task) {
  const headers = { 'Content-Type': 'application/json' };
  if (JUDGE0_API_KEY) headers['X-Auth-Token'] = JUDGE0_API_KEY;

  const submitRes = await fetch(`${JUDGE0_URL}/submissions?base64_encoded=false&wait=true`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      language_id: task.judge0LanguageId,
      source_code: task.code,
      stdin: task.stdin || '',
      cpu_time_limit: task.cpuTimeLimitSeconds || 10,
      wall_time_limit: (task.cpuTimeLimitSeconds || 10) + 5,
      memory_limit: task.memoryLimitKb || 262144,
      max_file_size: Math.max(64, Math.ceil((task.maxOutputBytes || 65536) / 1024)),
      enable_network: false,
    }),
  });

  if (!submitRes.ok) {
    throw new Error(`Judge0 HTTP ${submitRes.status}`);
  }
  const data = await submitRes.json();
  const statusId = data?.status?.id ?? 0;
  let status = 'COMPLETED';
  if (statusId === 5) status = 'TIMEOUT';
  else if (statusId === 6) status = 'COMPILE_ERROR';
  else if (statusId >= 7 && statusId <= 14) status = 'RUNTIME_ERROR';

  return {
    executionId: task.executionId,
    status,
    stdout: data.stdout || '',
    stderr: data.stderr || '',
    compileOutput: data.compile_output || '',
    exitCode: typeof data.exit_code === 'number' ? data.exit_code : statusId === 3 ? 0 : 1,
    runtimeMs: data.time ? Math.round(parseFloat(data.time) * 1000) : null,
    memoryKb: typeof data.memory === 'number' ? data.memory : null,
    message: data?.status?.description || null,
  };
}

async function main() {
  const conn = await amqplib.connect(RABBITMQ_URL);
  const ch = await conn.createChannel();
  await ch.assertExchange(EXCHANGE, 'direct', { durable: true });
  await ch.assertQueue(REQUEST_QUEUE, { durable: true });
  await ch.assertQueue(RESULT_QUEUE, { durable: true });
  await ch.bindQueue(REQUEST_QUEUE, EXCHANGE, REQUEST_QUEUE);
  await ch.bindQueue(RESULT_QUEUE, EXCHANGE, RESULT_QUEUE);
  await ch.prefetch(1);

  console.log(`[code-exec-worker] Listening on ${REQUEST_QUEUE} -> ${JUDGE0_URL}`);
  ch.consume(REQUEST_QUEUE, async (msg) => {
    if (!msg) return;
    let task;
    try {
      task = JSON.parse(msg.content.toString('utf8'));
      const result = await runInJudge0(task);
      ch.publish(EXCHANGE, RESULT_QUEUE, Buffer.from(JSON.stringify(result)), {
        contentType: 'application/json',
        persistent: true,
      });
    } catch (err) {
      if (task?.executionId) {
        const failure = {
          executionId: task.executionId,
          status: 'SANDBOX_UNAVAILABLE',
          stdout: '',
          stderr: '',
          compileOutput: '',
          exitCode: null,
          message: 'Isolated sandbox failed to execute job.',
        };
        ch.publish(EXCHANGE, RESULT_QUEUE, Buffer.from(JSON.stringify(failure)), {
          contentType: 'application/json',
          persistent: true,
        });
      }
      console.error('[code-exec-worker] Execution failed:', err?.message || err);
    } finally {
      ch.ack(msg);
    }
  });
}

main().catch((err) => {
  console.error('[code-exec-worker] Fatal startup error:', err?.message || err);
  process.exit(1);
});
