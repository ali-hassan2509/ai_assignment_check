from rest_framework import serializers
from .models import SubscriptionPlan, UsageRecord


class SubscriptionPlanSerializer(serializers.ModelSerializer):
    class Meta:
        model = SubscriptionPlan
        fields = [
            'id',
            'name',
            'ai_request_limit',
            'storage_limit_mb',
            'document_upload_limit',
            'price_monthly',
            'is_active',
            'created_at',
            'updated_at',
        ]


class UsageRecordSerializer(serializers.ModelSerializer):
    school_name = serializers.CharField(source='school.name', read_only=True)

    class Meta:
        model = UsageRecord
        fields = [
            'id',
            'school',
            'school_name',
            'month',
            'ai_requests_used',
            'storage_used_mb',
            'documents_uploaded',
            'created_at',
            'updated_at',
        ]
