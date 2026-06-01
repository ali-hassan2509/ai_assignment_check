from rest_framework import serializers
from .models import School


class SchoolSerializer(serializers.ModelSerializer):
    subscription_plan_name = serializers.CharField(source='subscription_plan.name', read_only=True)

    class Meta:
        model = School
        fields = [
            'id',
            'name',
            'logo',
            'email',
            'phone',
            'address',
            'subscription_plan',
            'subscription_plan_name',
            'created_at',
            'updated_at',
        ]
