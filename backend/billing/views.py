from rest_framework import permissions, viewsets
from .models import SubscriptionPlan, UsageRecord
from .serializers import SubscriptionPlanSerializer, UsageRecordSerializer


class SubscriptionPlanViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = SubscriptionPlan.objects.filter(is_active=True).all()
    serializer_class = SubscriptionPlanSerializer
    permission_classes = [permissions.IsAuthenticated]
    search_fields = ['name']
    ordering_fields = ['price_monthly', 'name', 'created_at']


class UsageRecordViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = UsageRecord.objects.select_related('school').all()
    serializer_class = UsageRecordSerializer
    permission_classes = [permissions.IsAuthenticated]
    filterset_fields = ['school', 'month']
    ordering_fields = ['month', 'created_at']

    def get_queryset(self):
        user = self.request.user
        if user.role == 'super_admin':
            return self.queryset
        if user.school_id:
            return self.queryset.filter(school_id=user.school_id)
        return self.queryset.none()
