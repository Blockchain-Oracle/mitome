# Mitome's landing page and docs: the static export, served by nginx. Build from the repository root:
#   docker build -f apps/site/Dockerfile -t mitome-site .
FROM node:22.23.3-bookworm-slim AS build
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /repo
COPY . .
# The site needs none of the app's packages (and so none of Midnight's install scripts).
RUN --mount=type=cache,target=/root/.npm npx -y npm@11.21.0 ci --workspace @mitome/site --ignore-scripts --no-audit --no-fund
RUN npm run build --workspace @mitome/site

FROM nginx:1.27.5-alpine
COPY apps/site/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/site/out /usr/share/nginx/html
EXPOSE 80
