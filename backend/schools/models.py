from django.db import models
from core.models import TimeStampedUUIDModel
from core.utils import school_logo_upload_path


class School(TimeStampedUUIDModel):
    name = models.CharField(max_length=255, unique=True)
    logo = models.ImageField(upload_to=school_logo_upload_path, blank=True, null=True)
    email = models.EmailField(unique=True)
    phone = models.CharField(max_length=30, blank=True)
    address = models.TextField(blank=True)
    subscription_plan = models.ForeignKey('billing.SubscriptionPlan', on_delete=models.PROTECT, related_name='schools')

    class Meta:
        ordering = ['name']
        indexes = [models.Index(fields=['name']), models.Index(fields=['email'])]

    def __str__(self) -> str:
        return self.name
