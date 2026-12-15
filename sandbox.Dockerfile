FROM eclipse-temurin:21-jdk
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 nodejs bash coreutils procps \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /workspace
