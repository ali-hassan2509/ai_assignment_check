from django.db import models
from core.models import TimeStampedUUIDModel


class EmailNotificationLog(TimeStampedUUIDModel):
    subject = models.CharField(max_length=255)
    recipient = models.EmailField()
    message = models.TextField()
    status = models.CharField(max_length=20, choices=[('pending', 'Pending'), ('sent', 'Sent'), ('failed', 'Failed')], default='pending')
    error_message = models.TextField(blank=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['recipient', 'status'])]

    def __str__(self) -> str:
        return f'{self.subject} -> {self.recipient}'
