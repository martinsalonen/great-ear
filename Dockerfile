# Two stages: Node builds the app, then only the built files are copied into a
# small unprivileged nginx image. The final image contains no Node, no
# node_modules and no source code.
#
# Base images are pinned by tag and digest (see docs/decisions.md). The Node
# version must match .nvmrc; CI's `container` job checks this.

FROM node:26.13.0-trixie-slim@sha256:5adad64f9a1fca2d51972caa65983634c8a774eb300d72b20f7f2a0f60368072 AS build
WORKDIR /app

# Dependencies first, so this layer is reused when only source files change.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# The commit this image was built from, and when. Smoke tests read
# /version.json to prove which commit is running; the app shows both.
ARG GIT_SHA=unknown
RUN printf '{"commit":"%s","built":"%s"}\n' "$GIT_SHA" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > dist/version.json

FROM nginxinc/nginx-unprivileged:1.30.6-alpine3.24@sha256:f5116ed4606f3eb015dd4a8e28cb9b351476dc0ad4bc6e9f93b19cec130cdf03
LABEL org.opencontainers.image.source="https://github.com/martinsalonen/great-ear"
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
# Which release and environment the container runs as. The image is built
# once and promoted, so it can't know its version when built: deploy.sh
# passes both with --env when it starts the container. The image's
# entrypoint then fills in this template, into /tmp because the container's
# filesystem is read-only, and nginx serves it as /release.json. If that
# fails, only /release.json is missing; nginx starts as usual.
ENV APP_RELEASE="" APP_ENVIRONMENT="" NGINX_ENVSUBST_OUTPUT_DIR=/tmp
COPY docker/release.json.template /etc/nginx/templates/release.json.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
