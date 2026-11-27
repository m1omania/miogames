# Frontend build
FROM node:20-bookworm-slim AS frontend
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
ENV VITE_API_BASE=
RUN npm run build

# Slim Python API (no Playwright / Camoufox — game only)
FROM python:3.12-slim-bookworm
WORKDIR /app

# The same DejaVu fonts are already shipped with the application.
COPY backend/app/assets/DejaVuSans*.ttf /usr/share/fonts/truetype/dejavu/

COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ ./
COPY --from=frontend /frontend/dist ./static

ENV PYTHONUNBUFFERED=1 \
    DATABASE_URL=sqlite:////data/miogames.db \
    CORS_ORIGINS=https://miogames.ru,https://www.miogames.ru \
    PUBLIC_BASE_URL=https://miogames.ru

EXPOSE 80
CMD ["sh", "-c", "mkdir -p /data /data/partner_logos /data/avatars && exec uvicorn app.main:app --host 0.0.0.0 --port 80"]
