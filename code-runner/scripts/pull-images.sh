#!/usr/bin/env bash
set -euo pipefail

IMAGES=(
  "python:3.12-alpine"
  "node:20-alpine"
  "eclipse-temurin:21-jdk"
  "gcc:13"
  "rust:1.79-slim"
  "ruby:3.3-alpine"
  "php:8.3-cli-alpine"
  "postgres:16-alpine"
  "mysql:8.0"
  "mongo:7"
)

for img in "${IMAGES[@]}"; do
  echo "Pulling ${img} ..."
  docker pull "${img}"
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUNNER_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

if ! docker image inspect lang-kotlin-go:local >/dev/null 2>&1; then
  echo "Building local image lang-kotlin-go:local ..."
  docker build -t lang-kotlin-go:local "${RUNNER_ROOT}/docker/lang-kotlin-go"
else
  echo "Local image lang-kotlin-go:local already exists."
fi

if ! docker image inspect csharp-runner:local >/dev/null 2>&1; then
  echo "Building local image csharp-runner:local ..."
  docker build -t csharp-runner:local "${RUNNER_ROOT}/docker/csharp-runner"
else
  echo "Local image csharp-runner:local already exists."
fi

echo "Pre-warming read-only Go stdlib cache volume (acklet-go-cache) ..."
docker volume create acklet-go-cache >/dev/null
docker run --rm -v acklet-go-cache:/gc lang-kotlin-go:local sh -c 'printf "package main\nimport (\n\"fmt\"\n\"os\"\n\"io\"\n\"bufio\"\n\"strings\"\n\"strconv\"\n\"math\"\n\"sort\"\n\"time\"\n\"encoding/json\"\n\"net/http\"\n)\nfunc main(){ _ = fmt.Println; _ = os.Args; _ = io.Copy; _ = bufio.NewReader; _ = strings.Split; _ = strconv.Itoa; _ = math.Sqrt; _ = sort.Ints; _ = time.Now; _ = json.Marshal; _ = http.Get }\n" > /tmp/warm.go && GOCACHE=/gc CGO_ENABLED=0 go build -o /tmp/warm /tmp/warm.go && chmod -R a+rX /gc'

echo "All runner images ready."
