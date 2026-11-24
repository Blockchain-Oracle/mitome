# Mitome's app (owner app, form pages, embeds, receipts): a static build served
# by nginx. Build from the repository root:
#   docker build -f apps/web/Dockerfile --build-arg VITE_API_URL=… --build-arg VITE_CHECKER_URL=… -t mitome-web .
ARG NODE_IMAGE=node:22.23.3-bookworm-slim

# The form contract, compiled with the pinned Compact toolchain. Compiling is
# deterministic, so these keys match the API's (and every deployed form's).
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

FROM ${NODE_IMAGE} AS build
WORKDIR /repo
COPY . .
COPY --from=contract /src/packages/contract/contract/managed packages/contract/contract/managed
RUN --mount=type=cache,target=/root/.npm npx -y npm@11.21.0 ci --workspace @mitome/web --ignore-scripts --no-audit --no-fund
# Public settings, baked into the build.
ARG VITE_API_URL
ARG VITE_CHECKER_URL
ARG VITE_DOCS_URL
RUN test -n "$VITE_API_URL" && test -n "$VITE_CHECKER_URL" && npm run build --workspace @mitome/web
RUN find apps/web/dist -type f \( -name '*.js' -o -name '*.css' -o -name '*.html' -o -name '*.json' -o -name '*.svg' -o -name '*.wasm' -o -name '*.prover' -o -name '*.verifier' -o -name '*.bzkir' -o -name '*.zkir' \) -size +1k -exec gzip -k -9 {} +

FROM nginx:1.27.5-alpine
ARG VITE_API_URL
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
# Link previews go to the API: fill in its origin (no path) for proxy_pass.
RUN api="$(echo "$VITE_API_URL" | sed -E 's#^(https?://[^/]+).*#\1#')" && test -n "$api" && sed -i "s#__API_URL__#${api}#g" /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
EXPOSE 80
