from __future__ import annotations

import logging
from celery import shared_task
from django.core.mail import send_mail
from .models import EmailNotificationLog

logger = logging.getLogger(__name__)


@shared_task(bind=True, autoretry_for=(Exception,), retry_backoff=True, max_retries=3)
def send_templated_email_task(self, subject: str, recipient_list: list[str], message: str) -> None:
    for recipient in recipient_list:
        log = EmailNotificationLog.objects.create(subject=subject, recipient=recipient, message=message, status='pending')
        try:
            send_mail(subject, message, None, [recipient], fail_silently=False)
            log.status = 'sent'
            log.save(update_fields=['status', 'updated_at'])
        except Exception as exc:
            log.status = 'failed'
            log.error_message = str(exc)
            log.save(update_fields=['status', 'error_message', 'updated_at'])
            logger.exception('Failed to send email to %s', recipient)
            raise
