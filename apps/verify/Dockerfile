# Mitome's checker: confirms a fact outside Midnight (passport, email code,
# account, wallet) and signs a pass the form's contract checks. Build from the
# repository root:
#   docker build -f apps/verify/Dockerfile -t mitome-verify .
ARG NODE_IMAGE=node:22.23.3-bookworm-slim

# The form contract, compiled with the pinned Compact toolchain (the pass
# signer uses its pure circuits).
FROM ${NODE_IMAGE} AS contract
ARG COMPACTC_VERSION=0.36.1
ARG TARGETARCH
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl unzip && rm -rf /var/lib/apt/lists/*
RUN case "${TARGETARCH:-amd64}" in \
      amd64) arch=x86_64; sum=9d5fedfec9ae775a1e47d5c6f785130b314c1c5c52cd1a4eb9fc56d1fc61d23a ;; \
      arm64) arch=aarch64; sum=7f07304d818d2bab6f96013277721238bbb96908ed8bf79273404d83a645c844 ;; \
      *) echo "no Compact build for ${TARGETARCH}" && exit 1 ;; \
    esac \
 && curl -fsSL -o /tmp/compactc.zip "https://github.com/midnightntwrk/compact/releases/download/compactc-v${COMPACTC_VERSION}/compactc_v${COMPACTC_VERSION}_${arch}-unknown-linux-musl.zip" \
 && echo "${sum}  /tmp/compactc.zip" | sha256sum -c - \
 && unzip -q /tmp/compactc.zip -d /opt/compactc && rm /tmp/compactc.zip
WORKDIR /src
COPY packages/contract/contract/form.compact packages/contract/contract/
RUN /opt/compactc/compactc packages/contract/contract/form.compact packages/contract/contract/managed/form

FROM ${NODE_IMAGE}
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# Every workspace's manifest, so npm ci can check the lockfile; only the
# checker's runtime packages are installed.
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/verify/package.json apps/verify/
COPY apps/web/package.json apps/web/
COPY apps/site/package.json apps/site/
COPY apps/lab/package.json apps/lab/
COPY packages/contract/package.json packages/contract/
COPY packages/crypto/package.json packages/crypto/
COPY packages/db/package.json packages/db/
COPY packages/form-schema/package.json packages/form-schema/
COPY packages/ui/package.json packages/ui/
RUN --mount=type=cache,target=/root/.npm npx -y npm@11.21.0 ci --omit=dev --workspace @mitome/verify --ignore-scripts --no-audit --no-fund
COPY packages/contract packages/contract
COPY packages/crypto packages/crypto
COPY packages/db packages/db
COPY packages/form-schema packages/form-schema
COPY apps/verify apps/verify
COPY --from=contract /src/packages/contract/contract/managed packages/contract/contract/managed
ENV PORT=8788
USER node
EXPOSE 8788
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 CMD curl -fsS http://127.0.0.1:8788/health || exit 1
# tsx compiles the TypeScript as it loads (the workspace packages are TypeScript sources).
CMD ["node", "--import", "tsx", "apps/verify/src/index.ts"]
