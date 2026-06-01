from django.contrib import admin
from .models import SubscriptionPlan, UsageRecord


@admin.register(SubscriptionPlan)
class SubscriptionPlanAdmin(admin.ModelAdmin):
    list_display = ('name', 'ai_request_limit', 'storage_limit_mb', 'document_upload_limit', 'price_monthly', 'is_active')


@admin.register(UsageRecord)
class UsageRecordAdmin(admin.ModelAdmin):
    list_display = ('school', 'month', 'ai_requests_used', 'storage_used_mb', 'documents_uploaded')
    list_filter = ('month',)
