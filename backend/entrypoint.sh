#!/bin/sh
set -e

echo "[backend] Waiting for PostgreSQL..."
python - <<'PY'
import os
import sys
import time
import psycopg

connection_kwargs = {
    'dbname': os.getenv('POSTGRES_DB', 'ai_assignment_checker'),
    'user': os.getenv('POSTGRES_USER', 'postgres'),
    'password': os.getenv('POSTGRES_PASSWORD', 'postgres'),
    'host': os.getenv('POSTGRES_HOST', 'db'),
    'port': os.getenv('POSTGRES_PORT', '5432'),
}

for attempt in range(1, 31):
    try:
        conn = psycopg.connect(**connection_kwargs)
        conn.close()
        print('[backend] PostgreSQL is ready.')
        break
    except Exception as exc:
        print(f'[backend] PostgreSQL not ready yet ({attempt}/30): {exc}')
        time.sleep(2)
else:
    sys.exit('[backend] PostgreSQL did not become available in time.')
PY

echo "[backend] Creating migrations if needed..."
python manage.py makemigrations --noinput

echo "[backend] Applying migrations..."
python manage.py migrate --noinput

echo "[backend] Collecting static files..."
python manage.py collectstatic --noinput

echo "[backend] Ensuring default superuser exists..."
python manage.py shell <<'PY'
import os
from django.contrib.auth import get_user_model

User = get_user_model()
email = os.getenv('DJANGO_SUPERUSER_EMAIL', 'admin@example.com')
password = os.getenv('DJANGO_SUPERUSER_PASSWORD', 'ChangeMe123!')

if email and password:
    if User.objects.filter(email=email).exists():
        print(f'[backend] Superuser already exists: {email}')
    else:
        User.objects.create_superuser(
            email=email,
            password=password,
            first_name='Super',
            last_name='Admin',
        )
        print(f'[backend] Superuser created: {email}')
else:
    print('[backend] Superuser credentials not provided. Skipping.')
PY

echo "[backend] Starting Django development server..."
exec python manage.py runserver 0.0.0.0:8000
