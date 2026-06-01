import os
from celery import Celery

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'app.settings.local')

app = Celery('ai_assignment_checker')
app.config_from_object('django.conf:settings', namespace='CELERY')
app.autodiscover_tasks()
