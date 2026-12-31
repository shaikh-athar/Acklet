// code-runner/test/security-and-multifile.test.mjs
import assert from 'node:assert/strict';

const BASE_URL = process.env.CODE_RUNNER_URL || 'http://127.0.0.1:5050';
const results = [];

async function runExec(payload) {
  const t0 = Date.now();
  const res = await fetch(`${BASE_URL}/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  return { httpStatus: res.status, data, ms: Date.now() - t0 };
}

async function test(name, category, fn) {
  const t0 = Date.now();
  try {
    await fn();
    const ms = Date.now() - t0;
    results.push({ name, category, status: 'PASS', ms });
    console.log(`PASS  [${category}] ${name} (${ms}ms)`);
  } catch (err) {
    const ms = Date.now() - t0;
    results.push({ name, category, status: 'FAIL', ms, error: err.message });
    console.error(`FAIL  [${category}] ${name} (${ms}ms): ${err.message}`);
  }
}

// 1. Hello world across new + existing server languages
const helloCases = [
  ['bash', 'echo "Hello, Bash!"', 'Hello, Bash!'],
  ['nodejs', 'console.log("Hello, Node!");', 'Hello, Node!'],
  ['java', 'public class Main { public static void main(String[] a){ System.out.println("Hello, Java!"); } }', 'Hello, Java!'],
  ['c', '#include <stdio.h>\nint main(){ printf("Hello, C!\\n"); return 0; }', 'Hello, C!'],
  ['cpp', '#include <iostream>\nint main(){ std::cout << "Hello, C++!" << std::endl; return 0; }', 'Hello, C++!'],
  ['go', 'package main\nimport "fmt"\nfunc main(){ fmt.Println("Hello, Go!") }', 'Hello, Go!'],
  ['rust', 'fn main(){ println!("Hello, Rust!"); }', 'Hello, Rust!'],
  ['kotlin', 'fun main(){ println("Hello, Kotlin!") }', 'Hello, Kotlin!'],
];

for (const [lang, code, expected] of helloCases) {
  await test(`${lang} hello world`, 'runner', async () => {
    const { httpStatus, data } = await runExec({ language: lang, code, stdin: '' });
    assert.equal(httpStatus, 200);
    assert.equal(data.status, 'ok', data.stderr);
    assert.equal(data.stdout.trim(), expected);
  });
}

// 2. Multi-file Java (Main.java -> Helper.java)
await test('java multi-file project', 'multifile', async () => {
  const { httpStatus, data } = await runExec({
    language: 'java',
    code: 'public class Main {}',
    stdin: '',
    files: [
      { filename: 'Helper.java', code: 'public class Helper { public static String greet(String n){ return "Hi, " + n + "!"; } }' },
      { filename: 'Main.java', code: 'public class Main { public static void main(String[] a){ System.out.println(Helper.greet("Athar")); } }' },
    ],
  });
  assert.equal(httpStatus, 200);
  assert.equal(data.status, 'ok', data.stderr);
  assert.equal(data.stdout.trim(), 'Hi, Athar!');
});

// 3. Error mapping: errorFile + errorLine
await test('java compile error reports errorFile and errorLine', 'errors', async () => {
  const { data } = await runExec({
    language: 'java',
    code: 'public class Main {\n  public static void main(String[] a){\n    int x = "oops";\n  }\n}',
    stdin: '',
  });
  assert.equal(data.status, 'error');
  assert.equal(data.errorLine, 3);
  assert.equal(data.errorFile, 'Main.java');
});

// 4. Stdin echo & exit code
await test('bash stdin echo and exit code 7', 'io', async () => {
  const echo = await runExec({ language: 'bash', code: 'read name\necho "Hi, $name"', stdin: 'Athar\n' });
  assert.equal(echo.data.stdout.trim(), 'Hi, Athar');
  const exit = await runExec({ language: 'bash', code: 'exit 7', stdin: '' });
  assert.equal(exit.data.status, 'error');
  assert.equal(exit.data.exitCode, 7);
});

// 5. Security tests
await test('security: container has no outbound network', 'security', async () => {
  const { data } = await runExec({
    language: 'nodejs',
    code: 'fetch("https://example.com").then(() => console.log("LEAK")).catch(() => console.log("BLOCKED"));',
    stdin: '',
  });
  assert.equal(data.stdout.trim(), 'BLOCKED');
});

await test('security: cannot read host /Users directory', 'security', async () => {
  const { data } = await runExec({
    language: 'bash',
    code: 'if [ -d /Users ]; then echo "LEAK"; else echo "ISOLATED"; fi',
    stdin: '',
  });
  assert.equal(data.stdout.trim(), 'ISOLATED');
});

await test('security: path traversal in files[] rejected safely', 'security', async () => {
  const { data } = await runExec({
    language: 'bash',
    code: 'echo "SAFE"',
    stdin: '',
    files: [
      { filename: '../../evil.sh', code: 'echo PWNED' },
      { filename: 'main.sh', code: 'echo "SAFE"' },
    ],
  });
  assert.equal(data.stdout.trim(), 'SAFE');
});

await test('security: infinite loop killed on timeout', 'security', async () => {
  const { data } = await runExec({ language: 'bash', code: 'while true; do :; done', stdin: '' });
  assert.equal(data.status, 'timeout');
});

await test('security: output > 64KB is capped', 'security', async () => {
  const { data } = await runExec({
    language: 'nodejs',
    code: 'process.stdout.write("A".repeat(120000));',
    stdin: '',
  });
  assert.equal(data.status, 'output_limit');
});

const passed = results.filter((r) => r.status === 'PASS').length;
const failed = results.filter((r) => r.status === 'FAIL').length;
console.log(`\nSummary: ${passed} PASS / ${failed} FAIL (${results.length} total)`);
if (failed > 0) process.exit(1);
