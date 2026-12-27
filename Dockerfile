# syntax=docker/dockerfile:1

# ---- gh CLI (separate stage so curl does not stay in the runtime image) ----
FROM debian:bookworm-slim AS gh
ARG GH_VERSION=2.106.1
RUN apt-get update \
 && apt-get install -y --no-install-recommends curl ca-certificates \
 && curl -fsSL -o /tmp/gh.tgz \
      "https://github.com/cli/cli/releases/download/v${GH_VERSION}/gh_${GH_VERSION}_linux_amd64.tar.gz" \
 && tar -xzf /tmp/gh.tgz -C /tmp \
 && mv "/tmp/gh_${GH_VERSION}_linux_amd64/bin/gh" /usr/local/bin/gh \
 && /usr/local/bin/gh --version

# ---- dependencies ----
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# ---- build ----
FROM node:22-bookworm-slim AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
ENV DATABASE_URL=postgresql://ci:ci@localhost:5432/ci
ENV MASTER_KEY=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=
ENV SESSION_SECRET=build-only-not-a-secret
RUN npm run build

# ---- runtime ----
FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=10000
ENV HOSTNAME=0.0.0.0

RUN apt-get update \
 && apt-get install -y --no-install-recommends git tar openssh-client ca-certificates postgresql-client python3 python3-venv \
 && rm -rf /var/lib/apt/lists/* \
 && npm install --global @sanity/cli@latest wrangler@latest \
 && python3 -m venv /opt/oci-cli \
 && /opt/oci-cli/bin/pip install --no-cache-dir oci-cli \
 && ln -s /opt/oci-cli/bin/oci /usr/local/bin/oci \
 && oci --version

COPY --from=gh /usr/local/bin/gh /usr/local/bin/gh
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/scripts/migrations/001_services.sql ./scripts/migrations/001_services.sql
COPY --from=builder /app/scripts/migrations/002_automation_template.sql ./scripts/migrations/002_automation_template.sql
COPY --from=builder /app/scripts/migrations/003_user_ai_providers.sql ./scripts/migrations/003_user_ai_providers.sql
COPY --from=builder /app/scripts/migrations/004_helper_chats.sql ./scripts/migrations/004_helper_chats.sql
COPY --from=builder /app/scripts/migrations/005_provider_automation_templates.sql ./scripts/migrations/005_provider_automation_templates.sql
COPY --from=builder /app/scripts/migrations/006_oracle_automation_template.sql ./scripts/migrations/006_oracle_automation_template.sql
COPY --from=builder /app/scripts/migrations/007_ssh_automation_template.sql ./scripts/migrations/007_ssh_automation_template.sql
COPY --from=builder /app/scripts/migrations/008_ai_provider_automation_templates.sql ./scripts/migrations/008_ai_provider_automation_templates.sql
COPY --from=builder /app/scripts/migrations/009_google_automation_template.sql ./scripts/migrations/009_google_automation_template.sql
COPY --from=builder /app/scripts/migrations/010_instabox_automation_template.sql ./scripts/migrations/010_instabox_automation_template.sql
COPY --from=builder /app/scripts/migrations/011_convenience.sql ./scripts/migrations/011_convenience.sql

EXPOSE 10000
CMD ["sh", "-c", "psql \"$DATABASE_URL\" -v ON_ERROR_STOP=1 -f /app/scripts/migrations/001_services.sql && psql \"$DATABASE_URL\" -v ON_ERROR_STOP=1 -f /app/scripts/migrations/002_automation_template.sql && psql \"$DATABASE_URL\" -v ON_ERROR_STOP=1 -f /app/scripts/migrations/003_user_ai_providers.sql && psql \"$DATABASE_URL\" -v ON_ERROR_STOP=1 -f /app/scripts/migrations/004_helper_chats.sql && psql \"$DATABASE_URL\" -v ON_ERROR_STOP=1 -f /app/scripts/migrations/005_provider_automation_templates.sql && psql \"$DATABASE_URL\" -v ON_ERROR_STOP=1 -f /app/scripts/migrations/006_oracle_automation_template.sql && psql \"$DATABASE_URL\" -v ON_ERROR_STOP=1 -f /app/scripts/migrations/007_ssh_automation_template.sql && psql \"$DATABASE_URL\" -v ON_ERROR_STOP=1 -f /app/scripts/migrations/008_ai_provider_automation_templates.sql && psql \"$DATABASE_URL\" -v ON_ERROR_STOP=1 -f /app/scripts/migrations/009_google_automation_template.sql && psql \"$DATABASE_URL\" -v ON_ERROR_STOP=1 -f /app/scripts/migrations/010_instabox_automation_template.sql && psql \"$DATABASE_URL\" -v ON_ERROR_STOP=1 -f /app/scripts/migrations/011_convenience.sql && exec node server.js"]
