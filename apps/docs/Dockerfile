# Mitome's docs: the static export, served by nginx. Build from the repository root:
#   docker build -f apps/docs/Dockerfile -t mitome-docs .
FROM node:22.23.3-bookworm-slim AS build
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /repo
COPY . .
# The docs need none of the app's packages (and so none of Midnight's install scripts).
RUN --mount=type=cache,target=/root/.npm npx -y npm@11.21.0 ci --workspace @mitome/docs --ignore-scripts --no-audit --no-fund
RUN npm run build --workspace @mitome/docs

FROM nginx:1.27.5-alpine
COPY apps/docs/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/docs/out /usr/share/nginx/html
EXPOSE 80
