FROM golang:1.22-bookworm AS go
FROM eclipse-temurin:21-jdk
COPY --from=go /usr/local/go /usr/local/go
ENV PATH=/usr/local/go/bin:/opt/kotlinc/bin:$PATH
ENV GOCACHE=/tmp/gocache GOPATH=/tmp/gopath
RUN apt-get update && apt-get install -y --no-install-recommends curl unzip ca-certificates \
 && curl -fL https://github.com/JetBrains/kotlin/releases/download/v2.5.0/kotlin-compiler-2.5.0.zip -o /tmp/k.zip \
 && unzip -q /tmp/k.zip -d /opt && rm -rf /tmp/k.zip /var/lib/apt/lists/*
WORKDIR /code
