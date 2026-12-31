// apps/tool-compiler/src/config/language-registry.ts

export type LanguageId =
  | 'python'
  | 'javascript'
  | 'java'
  | 'c'
  | 'cpp'
  | 'r'
  | 'sql'
  | 'html'
  | 'typescript'
  | 'go'
  | 'rust'
  | 'kotlin'
  | 'bash'
  | 'nodejs'
  | 'ruby'
  | 'php'
  | 'csharp'
  | 'express'
  | 'flask'
  | 'fastapi'
  | 'springboot'
  | 'postgresql'
  | 'mysql'
  | 'mongodb';

export type LanguageStatus = 'active' | 'coming_soon';
export type RunnerType = 'browser' | 'server' | 'preview' | 'db';
export type LanguageCategory = 'programming' | 'web' | 'backend' | 'databases';

export interface LanguagePickerItem {
  readonly key: string;
  readonly languageId: LanguageId;
  readonly name: string;
  readonly subtitle?: string;
  readonly category: LanguageCategory;
  readonly status: LanguageStatus;
  readonly aliases: ReadonlyArray<string>;
  readonly accentColor: string;
}

export interface LanguagePickerCategoryGroup {
  readonly id: LanguageCategory;
  readonly label: string;
  readonly items: ReadonlyArray<LanguagePickerItem>;
}

export const LANGUAGE_PICKER_CATEGORIES: ReadonlyArray<{ id: LanguageCategory; label: string }> = [
  { id: 'programming', label: 'Programming Languages' },
  { id: 'web', label: 'Web Languages' },
  { id: 'backend', label: 'Backend' },
  { id: 'databases', label: 'Databases' }
];

export interface LanguageRegistryEntry {
  readonly id: LanguageId;
  readonly name: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly monacoId: string;
  readonly defaultFilename: string;
  readonly fileName: string;
  readonly extension: string;
  readonly extraExtensions?: ReadonlyArray<string>;
  readonly version: string;
  readonly status: LanguageStatus;
  readonly runner: RunnerType;
  readonly timeoutMs: number;
  readonly errorRegex: RegExp | null;
  readonly accentColor: string;
  readonly category: LanguageCategory;
  readonly aliases: ReadonlyArray<string>;
  readonly packageManager?: string | null;
  readonly stdinPatterns: ReadonlyArray<RegExp>;
  readonly starterCode: string;
}

const JS_TS_STDIN_PATTERNS: ReadonlyArray<RegExp> = [
  /\bprompt\s*\(/,
  /\breadline\b/,
  /\bprocess\.stdin\b/
];

const C_CPP_STDIN_PATTERNS: ReadonlyArray<RegExp> = [
  /\bscanf\s*\(/,
  /\bcin\b/,
  /\bgetchar\s*\(/,
  /\bfgets\s*\(/,
  /\bgets\s*\(/
];

/**
 * Single source of truth for all Online Compiler languages.
 * The sidebar, file extension auto-detection, starter code, runner routing,
 * and error-line parsing all read from this registry.
 */
export const LANGUAGE_REGISTRY: ReadonlyArray<LanguageRegistryEntry> = [
  {
    id: 'python',
    name: 'Python',
    label: 'Python 3.12',
    shortLabel: 'Py',
    monacoId: 'python',
    defaultFilename: 'main.py',
    fileName: 'main.py',
    extension: 'py',
    version: '3.12',
    status: 'active',
    runner: 'browser',
    timeoutMs: 10000,
    errorRegex: /line (\d+)/i,
    accentColor: '#3776ab',
    category: 'programming',
    aliases: ['py', 'python3', 'py3'],
    packageManager: 'pip',
    stdinPatterns: [/\binput\s*\(/],
    starterCode: `# Say hi to someone special!
def greet(name: str) -> str:
    return f"Hello, {name}!"

if __name__ == "__main__":
    print(greet("World"))
`
  },
  {
    id: 'javascript',
    name: 'JavaScript',
    label: 'JavaScript',
    shortLabel: 'JS',
    monacoId: 'javascript',
    defaultFilename: 'main.js',
    fileName: 'main.js',
    extension: 'js',
    extraExtensions: ['mjs'],
    version: 'ES2023',
    status: 'active',
    runner: 'browser',
    timeoutMs: 10000,
    errorRegex: /<anonymous>:(\d+):\d+/,
    accentColor: '#eab308',
    category: 'programming',
    aliases: ['js', 'node', 'ecmascript', 'es2023'],
    packageManager: 'npm',
    stdinPatterns: JS_TS_STDIN_PATTERNS,
    starterCode: `// Try changing the name and hit Run!
function greet(name) {
  return \`Hello, \${name}!\`;
}

console.log(greet("World"));
`
  },
  {
    id: 'java',
    name: 'Java',
    label: 'Java 21',
    shortLabel: 'Ja',
    monacoId: 'java',
    defaultFilename: 'Main.java',
    fileName: 'Main.java',
    extension: 'java',
    version: '21',
    status: 'active',
    runner: 'server',
    timeoutMs: 20000,
    errorRegex: /Main\.java:(\d+)/i,
    accentColor: '#ea580c',
    category: 'programming',
    aliases: ['jdk', 'jvm', 'java21'],
    packageManager: 'maven',
    stdinPatterns: [/Scanner\s*\(\s*System\.in\s*\)/, /\bBufferedReader\b/, /\bSystem\.in\b/],
    starterCode: `// Write your idea, then hit Run!
public class Main {
    public static void main(String[] args) {
        System.out.println("Hello, World!");
    }
}
`
  },
  {
    id: 'c',
    name: 'C',
    label: 'C (GCC 13)',
    shortLabel: 'C',
    monacoId: 'c',
    defaultFilename: 'main.c',
    fileName: 'main.c',
    extension: 'c',
    extraExtensions: ['h'],
    version: 'GCC 13',
    status: 'active',
    runner: 'server',
    timeoutMs: 20000,
    errorRegex: /main\.c:(\d+)/i,
    accentColor: '#64748b',
    category: 'programming',
    aliases: ['gcc', 'clang', 'c11'],
    stdinPatterns: C_CPP_STDIN_PATTERNS,
    starterCode: `// Short, fast, and straight to the point.
#include <stdio.h>

int main(void) {
    printf("Hello, World!\\n");
    return 0;
}
`
  },
  {
    id: 'cpp',
    name: 'C++',
    label: 'C++ (G++ 13)',
    shortLabel: 'C++',
    monacoId: 'cpp',
    defaultFilename: 'main.cpp',
    fileName: 'main.cpp',
    extension: 'cpp',
    extraExtensions: ['cc', 'cxx', 'hpp'],
    version: 'G++ 13',
    status: 'active',
    runner: 'server',
    timeoutMs: 20000,
    errorRegex: /main\.cpp:(\d+)/i,
    accentColor: '#2563eb',
    category: 'programming',
    aliases: ['c++', 'cpp', 'g++', 'cc', 'cxx'],
    stdinPatterns: C_CPP_STDIN_PATTERNS,
    starterCode: `// Ready when you are — press Run!
#include <iostream>

int main() {
    std::cout << "Hello, World!" << std::endl;
    return 0;
}
`
  },
  {
    id: 'typescript',
    name: 'TypeScript',
    label: 'TypeScript 6.0',
    shortLabel: 'TS',
    monacoId: 'typescript',
    defaultFilename: 'main.ts',
    fileName: 'main.ts',
    extension: 'ts',
    version: '6.0',
    status: 'active',
    runner: 'browser',
    timeoutMs: 10000,
    errorRegex: /Line (\d+):/i,
    accentColor: '#3178c6',
    category: 'programming',
    aliases: ['ts', 'tsx'],
    packageManager: 'npm',
    stdinPatterns: JS_TS_STDIN_PATTERNS,
    starterCode: `// Clean code starts right here.
interface User {
  name: string;
  role: string;
}

const greet = (user: User): string => \`Hello, \${user.name} (\${user.role})!\`;

console.log(greet({ name: "World", role: "Developer" }));
`
  },
  {
    id: 'go',
    name: 'Go',
    label: 'Go 1.22',
    shortLabel: 'Go',
    monacoId: 'go',
    defaultFilename: 'main.go',
    fileName: 'main.go',
    extension: 'go',
    version: '1.22',
    status: 'active',
    runner: 'server',
    timeoutMs: 20000,
    errorRegex: /main\.go:(\d+)/,
    accentColor: '#00add8',
    category: 'programming',
    aliases: ['golang'],
    packageManager: 'go',
    stdinPatterns: [
      /bufio\.NewReader\s*\(\s*os\.Stdin\s*\)/,
      /bufio\.NewScanner\s*\(\s*os\.Stdin\s*\)/,
      /\bfmt\.Scan\w*\s*\(/
    ],
    starterCode: `// Keep it simple and hit Run!
package main

import "fmt"

func main() {
    fmt.Println("Hello, World!")
}
`
  },
  {
    id: 'rust',
    name: 'Rust',
    label: 'Rust 1.79',
    shortLabel: 'Rs',
    monacoId: 'rust',
    defaultFilename: 'main.rs',
    fileName: 'main.rs',
    extension: 'rs',
    version: '1.79',
    status: 'active',
    runner: 'server',
    timeoutMs: 30000,
    errorRegex: /main\.rs:(\d+)/i,
    accentColor: '#f97316',
    category: 'programming',
    aliases: ['rs', 'rustc'],
    packageManager: 'cargo',
    stdinPatterns: [/\bread_line\s*\(/, /\bstdin\s*\(\s*\)/],
    starterCode: `// Let's write something rock solid.
fn main() {
    println!("Hello, World!");
}
`
  },
  {
    id: 'kotlin',
    name: 'Kotlin',
    label: 'Kotlin 2.5',
    shortLabel: 'Kt',
    monacoId: 'kotlin',
    defaultFilename: 'main.kt',
    fileName: 'main.kt',
    extension: 'kt',
    version: '2.5',
    status: 'active',
    runner: 'server',
    timeoutMs: 45000,
    errorRegex: /main\.kt:(\d+)/,
    accentColor: '#7f52ff',
    category: 'programming',
    aliases: ['kt', 'jvm'],
    packageManager: 'gradle',
    stdinPatterns: [/\breadLine\s*\(/, /\breadln\s*\(/],
    starterCode: `// Expressive, concise, and ready to run!
fun main() {
    val name = "World"
    println("Hello, $name!")
}
`
  },
  {
    id: 'r',
    name: 'R',
    label: 'R 4.4',
    shortLabel: 'R',
    monacoId: 'r',
    defaultFilename: 'main.R',
    fileName: 'main.R',
    extension: 'R',
    version: '4.4',
    status: 'active',
    runner: 'browser',
    timeoutMs: 20000,
    errorRegex: /<text>:(\d+):\d+|line (\d+)/i,
    accentColor: '#276dc3',
    category: 'programming',
    aliases: ['rlang', 'webr', 'stats'],
    stdinPatterns: [],
    starterCode: `# Crunching numbers made friendly!
print("Hello")

x <- 1:5
sum(x)
`
  },
  {
    id: 'sql',
    name: 'SQL',
    label: 'SQL (SQLite)',
    shortLabel: 'SQL',
    monacoId: 'sql',
    defaultFilename: 'query.sql',
    fileName: 'query.sql',
    extension: 'sql',
    version: 'SQLite 3',
    status: 'active',
    runner: 'browser',
    timeoutMs: 10000,
    errorRegex: null,
    accentColor: '#0ea5e9',
    category: 'databases',
    aliases: ['sqlite', 'sql.js', 'db', 'database', 'query'],
    stdinPatterns: [],
    starterCode: `-- Explore a tiny sample table below
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL
);

INSERT INTO users (id, name, role) VALUES
  (1, 'Aarav', 'Frontend'),
  (2, 'Maya', 'Backend'),
  (3, 'Zain', 'Full-Stack');

SELECT id, name, role FROM users ORDER BY id;
`
  },
  {
    id: 'html',
    name: 'HTML',
    label: 'HTML5',
    shortLabel: 'HTML',
    monacoId: 'html',
    defaultFilename: 'index.html',
    fileName: 'index.html',
    extension: 'html',
    extraExtensions: ['htm'],
    version: '5',
    status: 'active',
    runner: 'browser',
    timeoutMs: 5000,
    errorRegex: null,
    accentColor: '#e34c26',
    category: 'web',
    aliases: ['html5', 'markup', 'web', 'css'],
    stdinPatterns: [],
    starterCode: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <style>
      body { font-family: system-ui, sans-serif; padding: 24px; color: #0f172a; }
      h1 { color: #2563eb; margin: 0 0 8px; }
      button { padding: 8px 14px; border-radius: 8px; border: none; background: #2563eb; color: #fff; cursor: pointer; }
    </style>
  </head>
  <body>
    <h1>Hello, World!</h1>
    <p id="msg">Click the button below to see a quick surprise.</p>
    <button onclick="document.getElementById('msg').textContent = 'Nice! You are all set.'">
      Say hello
    </button>
  </body>
</html>
`
  },
  {
    id: 'bash',
    name: 'Bash / sh',
    label: 'Bash / sh',
    shortLabel: 'sh',
    monacoId: 'shell',
    defaultFilename: 'main.sh',
    fileName: 'main.sh',
    extension: 'sh',
    version: 'POSIX',
    status: 'active',
    runner: 'server',
    timeoutMs: 10000,
    errorRegex: /line (\d+)/i,
    accentColor: '#334155',
    category: 'programming',
    aliases: ['shell', 'sh', 'bash'],
    packageManager: null,
    stdinPatterns: [/\bread\s+/],
    starterCode: `#!/bin/sh
echo "Hello, World!"
`
  },
  {
    id: 'nodejs',
    name: 'Node.js',
    label: 'Node.js 20',
    shortLabel: 'Node',
    monacoId: 'javascript',
    defaultFilename: 'main.mjs',
    fileName: 'main.mjs',
    extension: 'mjs',
    version: '20 LTS',
    status: 'active',
    runner: 'server',
    timeoutMs: 10000,
    errorRegex: /main\.mjs:(\d+)/i,
    accentColor: '#22c55e',
    category: 'backend',
    aliases: ['node', 'nodejs', 'js', 'server-js'],
    packageManager: 'npm',
    stdinPatterns: [...JS_TS_STDIN_PATTERNS, /readFileSync\s*\(\s*0/],
    starterCode: `// Run JavaScript on the server container!
console.log("Hello, World!");
`
  },
  {
    id: 'ruby',
    name: 'Ruby',
    label: 'Ruby 3.3',
    shortLabel: 'Rb',
    monacoId: 'ruby',
    defaultFilename: 'main.rb',
    fileName: 'main.rb',
    extension: 'rb',
    version: '3.3',
    status: 'active',
    runner: 'server',
    timeoutMs: 10000,
    errorRegex: /main\.rb:(\d+)/i,
    accentColor: '#dc2626',
    category: 'programming',
    aliases: ['rb', 'ruby'],
    packageManager: 'bundler',
    stdinPatterns: [/\bgets\b/, /\bSTDIN\b/],
    starterCode: `# Expressive, readable, and fun to write!
def greet(name)
  "Hello, #{name}!"
end

puts greet("World")

(1..3).each do |n|
  puts "Step #{n}"
end
`
  },
  {
    id: 'php',
    name: 'PHP',
    label: 'PHP 8.3',
    shortLabel: 'PHP',
    monacoId: 'php',
    defaultFilename: 'main.php',
    fileName: 'main.php',
    extension: 'php',
    version: '8.3',
    status: 'active',
    runner: 'server',
    timeoutMs: 10000,
    errorRegex: /on line (\d+)/i,
    accentColor: '#6366f1',
    category: 'programming',
    aliases: ['php'],
    packageManager: 'composer',
    stdinPatterns: [/\bfgets\s*\(/, /\bSTDIN\b/, /\breadline\s*\(/],
    starterCode: `<?php
// Quick, pragmatic, and ready to run!
function greet(string $name): string {
    return "Hello, {$name}!";
}

echo greet("World") . "\\n";

for ($i = 1; $i <= 3; $i++) {
    echo "Step {$i}\\n";
}
`
  },
  {
    id: 'csharp',
    name: 'C#',
    label: 'C# (.NET 8)',
    shortLabel: 'C#',
    monacoId: 'csharp',
    defaultFilename: 'main.cs',
    fileName: 'main.cs',
    extension: 'cs',
    version: '.NET 8',
    status: 'active',
    runner: 'server',
    timeoutMs: 30000,
    errorRegex: /Program\.cs\((\d+),\d+\)/,
    accentColor: '#7c3aed',
    category: 'programming',
    aliases: ['c#', 'cs', 'dotnet'],
    packageManager: 'nuget',
    stdinPatterns: [/Console\.ReadLine\s*\(/, /Console\.Read\s*\(/],
    starterCode: `// Clean, strongly typed, and fast on .NET 8!
using System;

class Program
{
    static string Greet(string name) => $"Hello, {name}!";

    static void Main()
    {
        Console.WriteLine(Greet("World"));

        for (int i = 1; i <= 3; i++)
        {
            Console.WriteLine($"Step {i}");
        }
    }
}
`
  },
  {
    id: 'express',
    name: 'Express',
    label: 'Express 4 (Node.js)',
    shortLabel: 'Exp',
    monacoId: 'javascript',
    defaultFilename: 'main.js',
    fileName: 'main.js',
    extension: 'js',
    version: '4.21',
    status: 'active',
    runner: 'preview',
    timeoutMs: 30000,
    errorRegex: /main\.js:(\d+)/i,
    accentColor: '#22c55e',
    category: 'backend',
    aliases: ['express', 'expressjs', 'node-express'],
    packageManager: 'npm',
    stdinPatterns: [],
    starterCode: `const express = require('express');
const app = express();

app.get('/', (_req, res) => {
  res.send(\`<!doctype html>
<html>
  <head><meta charset="utf-8"><style>
    body { font-family: system-ui, sans-serif; padding: 24px; color: #0f172a; }
    button { padding: 8px 14px; border: 0; border-radius: 8px; background: #16a34a; color: #fff; cursor: pointer; }
  </style></head>
  <body>
    <h1>Express Server Ready</h1>
    <button onclick="fetch('api/hello').then(r=>r.json()).then(d=>document.getElementById('out').textContent=JSON.stringify(d))">Call /api/hello</button>
    <pre id="out"></pre>
  </body>
</html>\`);
});

app.get('/api/hello', (_req, res) => {
  res.json({ message: 'hello' });
});

app.listen(3000, '127.0.0.1', () => console.log('Express listening on 3000'));
`
  },
  {
    id: 'flask',
    name: 'Flask',
    label: 'Flask 3.1 (Python)',
    shortLabel: 'Flk',
    monacoId: 'python',
    defaultFilename: 'main.py',
    fileName: 'main.py',
    extension: 'py',
    version: '3.1',
    status: 'active',
    runner: 'preview',
    timeoutMs: 30000,
    errorRegex: /line (\d+)/i,
    accentColor: '#3776ab',
    category: 'backend',
    aliases: ['flask', 'python-flask'],
    packageManager: 'pip',
    stdinPatterns: [],
    starterCode: `from flask import Flask, jsonify

app = Flask(__name__)

@app.get("/")
def home():
    return """<!doctype html>
<html>
  <head><meta charset="utf-8"><style>
    body { font-family: system-ui, sans-serif; padding: 24px; color: #0f172a; }
    button { padding: 8px 14px; border: 0; border-radius: 8px; background: #2563eb; color: #fff; cursor: pointer; }
  </style></head>
  <body>
    <h1>Flask Server Ready</h1>
    <button onclick="fetch('api/hello').then(r=>r.json()).then(d=>document.getElementById('out').textContent=JSON.stringify(d))">Call /api/hello</button>
    <pre id="out"></pre>
  </body>
</html>"""

@app.get("/api/hello")
def hello():
    return jsonify({"message": "hello"})

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000)
`
  },
  {
    id: 'fastapi',
    name: 'FastAPI',
    label: 'FastAPI 0.115',
    shortLabel: 'FA',
    monacoId: 'python',
    defaultFilename: 'main.py',
    fileName: 'main.py',
    extension: 'py',
    version: '0.115',
    status: 'active',
    runner: 'preview',
    timeoutMs: 30000,
    errorRegex: /line (\d+)/i,
    accentColor: '#0d9488',
    category: 'backend',
    aliases: ['fastapi', 'python-fastapi', 'uvicorn'],
    packageManager: 'pip',
    stdinPatterns: [],
    starterCode: `from fastapi import FastAPI
from fastapi.responses import HTMLResponse

app = FastAPI()

@app.get("/", response_class=HTMLResponse)
def home():
    return """<!doctype html>
<html>
  <head><meta charset="utf-8"><style>
    body { font-family: system-ui, sans-serif; padding: 24px; color: #0f172a; }
    button { padding: 8px 14px; border: 0; border-radius: 8px; background: #0d9488; color: #fff; cursor: pointer; }
  </style></head>
  <body>
    <h1>FastAPI Server Ready</h1>
    <button onclick="fetch('api/hello').then(r=>r.json()).then(d=>document.getElementById('out').textContent=JSON.stringify(d))">Call /api/hello</button>
    <pre id="out"></pre>
  </body>
</html>"""

@app.get("/api/hello")
def hello():
    return {"message": "hello"}
`
  },
  {
    id: 'springboot',
    name: 'Spring Boot',
    label: 'Spring Boot 3.3',
    shortLabel: 'SB',
    monacoId: 'java',
    defaultFilename: 'App.java',
    fileName: 'App.java',
    extension: 'java',
    version: '3.3',
    status: 'active',
    runner: 'preview',
    timeoutMs: 120000,
    errorRegex: /App\.java:\[(\d+),/i,
    accentColor: '#16a34a',
    category: 'backend',
    aliases: ['spring-boot', 'java-spring-boot', 'springboot', 'spring'],
    packageManager: 'maven',
    stdinPatterns: [],
    starterCode: `package com.example.app;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import java.util.Map;

@SpringBootApplication
@RestController
public class App {
    public static void main(String[] args) {
        SpringApplication.run(App.class, args);
    }

    @GetMapping(value = "/", produces = "text/html;charset=UTF-8")
    public String home() {
        return "<!doctype html><html><body style=\\"font-family:system-ui;padding:24px\\"><h1>Spring Boot Ready</h1><button onclick=\\"fetch('api/hello').then(r=>r.json()).then(d=>document.getElementById('out').textContent=JSON.stringify(d))\\">Call /api/hello</button><pre id=\\"out\\"></pre></body></html>";
    }

    @GetMapping("/api/hello")
    public Map<String, String> hello() {
        return Map.of("message", "hello");
    }
}
`
  },
  {
    id: 'postgresql',
    name: 'PostgreSQL',
    label: 'PostgreSQL 16',
    shortLabel: 'PG',
    monacoId: 'sql',
    defaultFilename: 'query.sql',
    fileName: 'query.sql',
    extension: 'sql',
    version: '16',
    status: 'active',
    runner: 'db',
    timeoutMs: 30000,
    errorRegex: /LINE (\d+):/i,
    accentColor: '#2563eb',
    category: 'databases',
    aliases: ['postgres', 'psql', 'postgresql', 'pg'],
    stdinPatterns: [],
    starterCode: `-- Seeded schema:
--   users(id, name, role, email)
--   projects(id, title, owner_id)

SELECT u.id, u.name, u.role, p.title AS project
FROM users u
LEFT JOIN projects p ON p.owner_id = u.id
ORDER BY u.id;
`
  },
  {
    id: 'mysql',
    name: 'MySQL',
    label: 'MySQL 8.0',
    shortLabel: 'My',
    monacoId: 'sql',
    defaultFilename: 'query.sql',
    fileName: 'query.sql',
    extension: 'sql',
    version: '8.0',
    status: 'active',
    runner: 'db',
    timeoutMs: 60000,
    errorRegex: /at line (\d+)/i,
    accentColor: '#0284c7',
    category: 'databases',
    aliases: ['mysql', 'mariadb'],
    stdinPatterns: [],
    starterCode: `-- Seeded schema:
--   users(id, name, role, email)
--   projects(id, title, owner_id)

SELECT u.id, u.name, u.role, p.title AS project
FROM users u
LEFT JOIN projects p ON p.owner_id = u.id
ORDER BY u.id;
`
  },
  {
    id: 'mongodb',
    name: 'MongoDB',
    label: 'MongoDB 7',
    shortLabel: 'Mg',
    monacoId: 'javascript',
    defaultFilename: 'query.js',
    fileName: 'query.js',
    extension: 'js',
    version: '7',
    status: 'active',
    runner: 'db',
    timeoutMs: 30000,
    errorRegex: /<anonymous>:(\d+)/i,
    accentColor: '#16a34a',
    category: 'databases',
    aliases: ['mongo', 'mongodb', 'mongosh'],
    stdinPatterns: [],
    starterCode: `// Seeded collections:
//   users({ _id, name, role, email })
//   projects({ _id, title, owner_id })

db.users.find({}, { _id: 1, name: 1, role: 1, email: 1 }).sort({ _id: 1 })
`
  }
];

export const REGISTRY_EXTENSION_MAP: Readonly<Record<string, LanguageId>> = Object.freeze(
  LANGUAGE_REGISTRY.reduce<Record<string, LanguageId>>((acc, entry) => {
    const primary = entry.extension.toLowerCase();
    if (!acc[primary]) acc[primary] = entry.id;
    for (const extra of entry.extraExtensions ?? []) {
      const k = extra.toLowerCase();
      if (!acc[k]) acc[k] = entry.id;
    }
    return acc;
  }, {})
);

export function getLanguageById(id: string): LanguageRegistryEntry | undefined {
  return LANGUAGE_REGISTRY.find((entry) => entry.id === id);
}

/**
 * Single-source per-language check for whether source code appears to read stdin.
 * Reads patterns directly from LANGUAGE_REGISTRY.
 */
export function detectStdinRequired(languageId: LanguageId, source: string): boolean {
  if (!source) return false;
  const entry = getLanguageById(languageId);
  if (!entry || entry.stdinPatterns.length === 0) return false;
  return entry.stdinPatterns.some((pattern) => pattern.test(source));
}

/**
 * KEEP-only picker catalog items derived from the single language registry file.
 * Active entries execute end-to-end; everything else stays visibly disabled as coming soon.
 */
const EXTRA_PICKER_ITEMS: ReadonlyArray<LanguagePickerItem> = [
  // Shared active entries displayed in secondary categories
  { key: 'programming-sql', languageId: 'sql', name: 'SQL (SQLite)', subtitle: 'SQLite 3', category: 'programming', status: 'active', aliases: ['sqlite', 'sqlite3', 'sql.js'], accentColor: '#0ea5e9' },
  { key: 'backend-kotlin', languageId: 'kotlin', name: 'Kotlin', subtitle: 'Server runner', category: 'backend', status: 'active', aliases: ['kt', 'kotlin'], accentColor: '#7f52ff' },
  { key: 'backend-go', languageId: 'go', name: 'Go', subtitle: 'Server runner', category: 'backend', status: 'active', aliases: ['go', 'golang'], accentColor: '#00add8' }
];

export function buildLanguagePickerGroups(): ReadonlyArray<LanguagePickerCategoryGroup> {
  const baseItems: LanguagePickerItem[] = LANGUAGE_REGISTRY.map((entry) => ({
    key: `${entry.category}-${entry.id}`,
    languageId: entry.id,
    name: entry.id === 'sql' ? 'SQL (SQLite)' : entry.name,
    subtitle: entry.version,
    category: entry.category,
    status: entry.status,
    aliases: entry.aliases,
    accentColor: entry.accentColor
  }));
  const all = [...baseItems, ...EXTRA_PICKER_ITEMS];
  const orderProgramming = ['python', 'javascript', 'java', 'c', 'c++', 'typescript', 'go', 'rust', 'kotlin', 'c#', 'php', 'ruby', 'r', 'bash / sh', 'sql (sqlite)'];
  const orderBackend = ['node.js', 'express', 'flask', 'fastapi', 'spring boot', 'kotlin', 'go'];
  const orderDb = ['sql (sqlite)', 'postgresql', 'mysql', 'mongodb'];

  const sortByOrder = (items: LanguagePickerItem[], order: string[]) =>
    [...items].sort((a, b) => {
      const ia = order.indexOf(a.name.toLowerCase());
      const ib = order.indexOf(b.name.toLowerCase());
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    });

  return LANGUAGE_PICKER_CATEGORIES.map((cat) => {
    const filtered = all.filter((item) => item.category === cat.id);
    const items =
      cat.id === 'programming'
        ? sortByOrder(filtered, orderProgramming)
        : cat.id === 'backend'
          ? sortByOrder(filtered, orderBackend)
          : cat.id === 'databases'
            ? sortByOrder(filtered, orderDb)
            : filtered;
    return {
      id: cat.id,
      label: cat.label,
      items
    };
  }).filter((g) => g.items.length > 0);
}

export function filterLanguagePickerGroups(
  query: string
): ReadonlyArray<LanguagePickerCategoryGroup> {
  const q = query.trim().toLowerCase();
  const groups = buildLanguagePickerGroups();
  if (!q) return groups;
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          item.languageId.toLowerCase().includes(q) ||
          group.label.toLowerCase().includes(q) ||
          item.aliases.some((alias) => alias.toLowerCase().includes(q))
      )
    }))
    .filter((group) => group.items.length > 0);
}
