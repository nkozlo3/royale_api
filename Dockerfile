FROM python:3.13-slim

ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

RUN useradd --system --create-home app && mkdir -p instance && chown app instance
USER app

EXPOSE 8080

CMD ["sh", "-c", "flask db upgrade && exec gunicorn --bind 0.0.0.0:8080 --workers 4 wsgi:app"]
