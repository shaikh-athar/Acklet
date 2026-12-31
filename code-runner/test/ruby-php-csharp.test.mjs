// code-runner/test/ruby-php-csharp.test.mjs
// End-to-end verification suite for Ruby 3.3, PHP 8.3, and C# (.NET 8) runners.
import assert from 'node:assert/strict';

const BASE_URL = process.env.CODE_RUNNER_URL || 'http://127.0.0.1:5050';
const results = [];

async function runCode(language, code, stdin = '') {
  const start = Date.now();
  const res = await fetch(`${BASE_URL}/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ language, code, stdin }),
  });
  const body = await res.json();
  return { httpStatus: res.status, body, elapsedMs: Date.now() - start };
}

async function test(language, name, fn) {
  const start = Date.now();
  try {
    await fn();
    const duration = Date.now() - start;
    results.push({ language, test: name, status: 'PASS', durationMs: duration });
    console.log(`PASS  [${language}] ${name} (${duration}ms)`);
  } catch (err) {
    const duration = Date.now() - start;
    results.push({ language, test: name, status: 'FAIL', durationMs: duration, error: err.message });
    console.error(`FAIL  [${language}] ${name} (${duration}ms): ${err.message}`);
  }
}

async function main() {
  const healthRes = await fetch(`${BASE_URL}/health`);
  const health = await healthRes.json();
  assert.equal(health.ok, true, 'code-runner must be healthy');
  const langsRes = await fetch(`${BASE_URL}/languages`);
  const langsPayload = await langsRes.json();
  const langIds = (Array.isArray(langsPayload) ? langsPayload : langsPayload.languages || []).map((l) => l.id);
  for (const id of ['ruby', 'php', 'csharp']) {
    assert.ok(langIds.includes(id), `/languages must include ${id}`);
  }

  // ==================== RUBY 3.3 ====================
  await test('ruby', 'hello world exact stdout', async () => {
    const { body } = await runCode('ruby', 'puts "Hello, World!"');
    assert.equal(body.status, 'ok');
    assert.equal(body.exitCode, 0);
    assert.equal(body.stdout.trim(), 'Hello, World!');
    assert.equal(body.stderr, '');
    assert.equal(body.errorLine, null);
    assert.equal(body.errorFile, null);
  });

  await test('ruby', 'runtime error + errorLine + errorFile', async () => {
    const code = 'a = 1\nb = 2\nc = 3\nputs undefined_var_xyz\n';
    const { body } = await runCode('ruby', code);
    assert.equal(body.status, 'error');
    assert.notEqual(body.exitCode, 0);
    assert.equal(body.errorLine, 4);
    assert.equal(body.errorFile, 'main.rb');
    assert.match(body.stderr, /undefined_var_xyz|NameError/);
  });

  await test('ruby', 'stdin echo', async () => {
    const code = 'name = gets&.chomp || ""\nputs "Hi, #{name}!"\n';
    const { body } = await runCode('ruby', code, 'Athar\n');
    assert.equal(body.status, 'ok');
    assert.equal(body.stdout.trim(), 'Hi, Athar!');
  });

  await test('ruby', 'unicode output', async () => {
    const { body } = await runCode('ruby', '# encoding: utf-8\nputs "नमस्ते"');
    assert.equal(body.status, 'ok');
    assert.equal(body.stdout.trim(), 'नमस्ते');
  });

  await test('ruby', 'exit code 3', async () => {
    const { body } = await runCode('ruby', 'exit 3');
    assert.equal(body.status, 'error');
    assert.equal(body.exitCode, 3);
    assert.equal(body.errorFile, 'main.rb');
  });

  await test('ruby', 'output limit > 64KB', async () => {
    const { body } = await runCode('ruby', 'puts "A" * 100000');
    assert.equal(body.status, 'output_limit');
  });

  await test('ruby', 'infinite loop timeout', async () => {
    const { body } = await runCode('ruby', 'loop do; end');
    assert.equal(body.status, 'timeout');
    assert.equal(body.exitCode, 124);
  });

  await test('ruby', 'security: no network & read-only root', async () => {
    const code = [
      'require "socket"',
      'begin',
      '  TCPSocket.new("1.1.1.1", 80)',
      '  puts "NET_OK"',
      'rescue => e',
      '  puts "NET_BLOCKED"',
      'end',
      'begin',
      '  File.write("/root_test.txt", "x")',
      '  puts "WRITE_OK"',
      'rescue => e',
      '  puts "WRITE_BLOCKED"',
      'end',
      'puts File.exist?("/Users/ayaz") ? "HOST_VISIBLE" : "HOST_HIDDEN"',
    ].join('\n');
    const { body } = await runCode('ruby', code);
    assert.equal(body.status, 'ok');
    assert.match(body.stdout, /NET_BLOCKED/);
    assert.match(body.stdout, /WRITE_BLOCKED/);
    assert.match(body.stdout, /HOST_HIDDEN/);
  });

  // ==================== PHP 8.3 ====================
  await test('php', 'hello world exact stdout', async () => {
    const { body } = await runCode('php', '<?php\necho "Hello, World!\\n";\n');
    assert.equal(body.status, 'ok');
    assert.equal(body.exitCode, 0);
    assert.equal(body.stdout.trim(), 'Hello, World!');
    assert.equal(body.stderr, '');
    assert.equal(body.errorLine, null);
    assert.equal(body.errorFile, null);
  });

  await test('php', 'parse/compile error goes to stderr + errorLine + errorFile', async () => {
    const code = '<?php\n$a = 1;\n$b = 2;\necho "broken"\necho $a;\n';
    const { body } = await runCode('php', code);
    assert.equal(body.status, 'error');
    assert.notEqual(body.exitCode, 0);
    assert.equal(body.stdout.trim(), '');
    assert.match(body.stderr, /Parse error|syntax error/i);
    assert.equal(body.errorLine, 5);
    assert.equal(body.errorFile, 'main.php');
  });

  await test('php', 'runtime error (Error) + errorLine + errorFile', async () => {
    const code = '<?php\n$x = 1;\n$y = 2;\nmissing_fn_xyz();\n';
    const { body } = await runCode('php', code);
    assert.equal(body.status, 'error');
    assert.notEqual(body.exitCode, 0);
    assert.equal(body.stdout.trim(), '');
    assert.match(body.stderr, /Fatal error|undefined function/i);
    assert.equal(body.errorLine, 4);
    assert.equal(body.errorFile, 'main.php');
  });

  await test('php', 'stdin echo', async () => {
    const code = '<?php\n$name = trim(fgets(STDIN) ?: "");\necho "Hi, {$name}!\\n";\n';
    const { body } = await runCode('php', code, 'Athar\n');
    assert.equal(body.status, 'ok');
    assert.equal(body.stdout.trim(), 'Hi, Athar!');
  });

  await test('php', 'unicode output', async () => {
    const { body } = await runCode('php', '<?php\necho "नमस्ते\\n";\n');
    assert.equal(body.status, 'ok');
    assert.equal(body.stdout.trim(), 'नमस्ते');
  });

  await test('php', 'exit code 3', async () => {
    const { body } = await runCode('php', '<?php\nexit(3);\n');
    assert.equal(body.status, 'error');
    assert.equal(body.exitCode, 3);
    assert.equal(body.errorFile, 'main.php');
  });

  await test('php', 'output limit > 64KB', async () => {
    const { body } = await runCode('php', '<?php\necho str_repeat("B", 100000);\n');
    assert.equal(body.status, 'output_limit');
  });

  await test('php', 'infinite loop timeout', async () => {
    const { body } = await runCode('php', '<?php\nwhile (true) {}\n');
    assert.equal(body.status, 'timeout');
    assert.equal(body.exitCode, 124);
  });

  await test('php', 'security: no network & read-only root', async () => {
    const code = [
      '<?php',
      '$fp = @fsockopen("1.1.1.1", 80, $errno, $errstr, 1);',
      'echo $fp ? "NET_OK\\n" : "NET_BLOCKED\\n";',
      '$w = @file_put_contents("/root_test.txt", "x");',
      'echo $w === false ? "WRITE_BLOCKED\\n" : "WRITE_OK\\n";',
      'echo file_exists("/Users/ayaz") ? "HOST_VISIBLE\\n" : "HOST_HIDDEN\\n";',
    ].join('\n');
    const { body } = await runCode('php', code);
    assert.equal(body.status, 'ok');
    assert.match(body.stdout, /NET_BLOCKED/);
    assert.match(body.stdout, /WRITE_BLOCKED/);
    assert.match(body.stdout, /HOST_HIDDEN/);
  });

  // ==================== C# (.NET 8) ====================
  await test('csharp', 'hello world exact stdout', async () => {
    const code = [
      'using System;',
      'class Program {',
      '  static void Main() {',
      '    Console.WriteLine("Hello, World!");',
      '  }',
      '}',
    ].join('\n');
    const { body } = await runCode('csharp', code);
    assert.equal(body.status, 'ok', `stderr=${body.stderr} stdout=${body.stdout}`);
    assert.equal(body.exitCode, 0);
    assert.equal(body.stdout.trim(), 'Hello, World!');
    assert.equal(body.stderr, '');
    assert.equal(body.errorLine, null);
    assert.equal(body.errorFile, null);
  });

  await test('csharp', 'compile error + errorLine + errorFile=main.cs', async () => {
    const code = [
      'using System;',
      'class Program {',
      '  static void Main() {',
      '    int x = "not a number";',
      '    Console.WriteLine(x);',
      '  }',
      '}',
    ].join('\n');
    const { body } = await runCode('csharp', code);
    assert.equal(body.status, 'error');
    assert.notEqual(body.exitCode, 0);
    assert.equal(body.errorLine, 4);
    assert.equal(body.errorFile, 'main.cs');
    assert.match(body.stderr, /CS0029/);
  });

  await test('csharp', 'runtime error', async () => {
    const code = [
      'using System;',
      'class Program {',
      '  static void Main() {',
      '    throw new InvalidOperationException("boom");',
      '  }',
      '}',
    ].join('\n');
    const { body } = await runCode('csharp', code);
    assert.equal(body.status, 'error');
    assert.notEqual(body.exitCode, 0);
    assert.match(body.stderr, /InvalidOperationException|boom/);
    assert.equal(body.errorFile, 'main.cs');
  });

  await test('csharp', 'stdin echo', async () => {
    const code = [
      'using System;',
      'class Program {',
      '  static void Main() {',
      '    var name = Console.ReadLine() ?? "";',
      '    Console.WriteLine($"Hi, {name}!");',
      '  }',
      '}',
    ].join('\n');
    const { body } = await runCode('csharp', code, 'Athar\n');
    assert.equal(body.status, 'ok', `stderr=${body.stderr}`);
    assert.equal(body.stdout.trim(), 'Hi, Athar!');
  });

  await test('csharp', 'unicode output', async () => {
    const code = [
      'using System;',
      'class Program {',
      '  static void Main() {',
      '    Console.OutputEncoding = System.Text.Encoding.UTF8;',
      '    Console.WriteLine("नमस्ते");',
      '  }',
      '}',
    ].join('\n');
    const { body } = await runCode('csharp', code);
    assert.equal(body.status, 'ok', `stderr=${body.stderr}`);
    assert.equal(body.stdout.trim(), 'नमस्ते');
  });

  await test('csharp', 'exit code 3', async () => {
    const code = [
      'using System;',
      'class Program {',
      '  static void Main() {',
      '    Environment.Exit(3);',
      '  }',
      '}',
    ].join('\n');
    const { body } = await runCode('csharp', code);
    assert.equal(body.status, 'error');
    assert.equal(body.exitCode, 3);
    assert.equal(body.errorFile, 'main.cs');
  });

  await test('csharp', 'output limit > 64KB', async () => {
    const code = [
      'using System;',
      'class Program {',
      '  static void Main() {',
      '    Console.WriteLine(new string(\'C\', 100000));',
      '  }',
      '}',
    ].join('\n');
    const { body } = await runCode('csharp', code);
    assert.equal(body.status, 'output_limit');
  });

  await test('csharp', 'security: no network & read-only root', async () => {
    const code = [
      'using System;',
      'using System.IO;',
      'using System.Net.Sockets;',
      'class Program {',
      '  static void Main() {',
      '    try { using var c = new TcpClient("1.1.1.1", 80); Console.WriteLine("NET_OK"); }',
      '    catch { Console.WriteLine("NET_BLOCKED"); }',
      '    try { File.WriteAllText("/root_test.txt", "x"); Console.WriteLine("WRITE_OK"); }',
      '    catch { Console.WriteLine("WRITE_BLOCKED"); }',
      '    Console.WriteLine(Directory.Exists("/Users/ayaz") ? "HOST_VISIBLE" : "HOST_HIDDEN");',
      '  }',
      '}',
    ].join('\n');
    const { body } = await runCode('csharp', code);
    assert.equal(body.status, 'ok', `stderr=${body.stderr}`);
    assert.match(body.stdout, /NET_BLOCKED/);
    assert.match(body.stdout, /WRITE_BLOCKED/);
    assert.match(body.stdout, /HOST_HIDDEN/);
  });

  await test('csharp', 'infinite loop timeout', async () => {
    const code = [
      'class Program {',
      '  static void Main() {',
      '    while (true) {}',
      '  }',
      '}',
    ].join('\n');
    const { body } = await runCode('csharp', code);
    assert.equal(body.status, 'timeout');
    assert.equal(body.exitCode, 124);
  });

  console.log('\n=== SUMMARY TABLE ===');
  for (const r of results) {
    console.log(`${r.language} | ${r.test} | ${r.status} | ${r.durationMs}ms`);
  }
  const failed = results.filter((r) => r.status === 'FAIL');
  console.log(`\nTotal: ${results.length} | Passed: ${results.length - failed.length} | Failed: ${failed.length}`);
  if (failed.length > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
