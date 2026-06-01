from __future__ import annotations

import os
import subprocess
import sys
import time

import psycopg


def wait_for_postgres(max_attempts: int = 30, delay_seconds: int = 2) -> None:
    print('[backend] Waiting for PostgreSQL...')
    connection_kwargs = {
        'dbname': os.getenv('POSTGRES_DB', 'ai_assignment_checker'),
        'user': os.getenv('POSTGRES_USER', 'postgres'),
        'password': os.getenv('POSTGRES_PASSWORD', 'postgres'),
        'host': os.getenv('POSTGRES_HOST', 'db'),
        'port': os.getenv('POSTGRES_PORT', '5432'),
    }

    for attempt in range(1, max_attempts + 1):
        try:
            conn = psycopg.connect(**connection_kwargs)
            conn.close()
            print('[backend] PostgreSQL is ready.')
            return
        except Exception as exc:  # pragma: no cover - startup helper
            print(f'[backend] PostgreSQL not ready yet ({attempt}/{max_attempts}): {exc}')
            time.sleep(delay_seconds)

    raise SystemExit('[backend] PostgreSQL did not become available in time.')


def run_manage_py(*args: str) -> None:
    command = [sys.executable, 'manage.py', *args]
    print(f"[backend] Running: {' '.join(command)}")
    subprocess.run(command, check=True)


def ensure_subscription_plans() -> None:
    print('[backend] Ensuring default subscription plans exist...')
    shell_script = """
from billing.models import SubscriptionPlan, SubscriptionTier
plans = [
    {
        'name': SubscriptionTier.FREE,
        'ai_request_limit': 100,
        'storage_limit_mb': 1024,
        'document_upload_limit': 100,
        'price_monthly': 0,
    },
    {
        'name': SubscriptionTier.PRO,
        'ai_request_limit': 5000,
        'storage_limit_mb': 10240,
        'document_upload_limit': 2000,
        'price_monthly': 49,
    },
    {
        'name': SubscriptionTier.ENTERPRISE,
        'ai_request_limit': 50000,
        'storage_limit_mb': 102400,
        'document_upload_limit': 20000,
        'price_monthly': 199,
    },
]
for plan in plans:
    SubscriptionPlan.objects.update_or_create(name=plan['name'], defaults=plan)
print('[backend] Subscription plans ready.')
"""
    run_manage_py('shell', '-c', shell_script)


def ensure_superuser() -> None:
    print('[backend] Ensuring default superuser exists...')
    email = os.getenv('DJANGO_SUPERUSER_EMAIL', 'admin@example.com')
    password = os.getenv('DJANGO_SUPERUSER_PASSWORD', 'ChangeMe123!')

    shell_script = f"""
from django.contrib.auth import get_user_model
User = get_user_model()
email = {email!r}
password = {password!r}
if email and password:
    if User.objects.filter(email=email).exists():
        print('[backend] Superuser already exists:', email)
    else:
        User.objects.create_superuser(
            email=email,
            password=password,
            first_name='Super',
            last_name='Admin',
        )
        print('[backend] Superuser created:', email)
else:
    print('[backend] Superuser credentials missing. Skipping.')
"""
    run_manage_py('shell', '-c', shell_script)


def main() -> None:
    wait_for_postgres()
    run_manage_py('makemigrations', '--noinput')
    run_manage_py('migrate', '--noinput')
    run_manage_py('collectstatic', '--noinput')
    ensure_subscription_plans()
    ensure_superuser()
    print('[backend] Starting Django development server...')
    print('[backend] Open these URLs in your browser:')
    print('[backend]   http://localhost:8000/')
    print('[backend]   http://localhost:8000/api/docs/')
    print('[backend]   http://localhost:8000/api/health/')
    os.execvp(sys.executable, [sys.executable, 'manage.py', 'runserver', '0.0.0.0:8000'])


if __name__ == '__main__':
    main()
