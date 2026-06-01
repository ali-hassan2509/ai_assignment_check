from django.db import models
from core.models import TimeStampedUUIDModel


class SubscriptionTier(models.TextChoices):
    FREE = 'free', 'Free'
    PRO = 'pro', 'Pro'
    ENTERPRISE = 'enterprise', 'Enterprise'


class SubscriptionPlan(TimeStampedUUIDModel):
    name = models.CharField(max_length=50, choices=SubscriptionTier.choices, unique=True)
    ai_request_limit = models.PositiveIntegerField(default=100)
    storage_limit_mb = models.PositiveIntegerField(default=1024)
    document_upload_limit = models.PositiveIntegerField(default=100)
    price_monthly = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ['price_monthly']

    def __str__(self) -> str:
        return self.get_name_display()


class UsageRecord(TimeStampedUUIDModel):
    school = models.ForeignKey('schools.School', on_delete=models.CASCADE, related_name='usage_records')
    month = models.DateField()
    ai_requests_used = models.PositiveIntegerField(default=0)
    storage_used_mb = models.PositiveIntegerField(default=0)
    documents_uploaded = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['school', 'month'], name='unique_school_month_usage'),
        ]
        indexes = [models.Index(fields=['school', 'month'])]

    def __str__(self) -> str:
        return f'{self.school.name} - {self.month:%Y-%m}'
