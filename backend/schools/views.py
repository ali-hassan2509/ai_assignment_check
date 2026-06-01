from rest_framework import viewsets
from rest_framework.permissions import IsAuthenticated
from .models import School
from .serializers import SchoolSerializer


class SchoolViewSet(viewsets.ModelViewSet):
    queryset = School.objects.select_related('subscription_plan').all()
    serializer_class = SchoolSerializer
    permission_classes = [IsAuthenticated]
    filterset_fields = ['subscription_plan__name']
    search_fields = ['name', 'email']
    ordering_fields = ['name', 'created_at']

    def get_queryset(self):
        user = self.request.user
        if user.role == 'super_admin':
            return self.queryset
        if user.school_id:
            return self.queryset.filter(id=user.school_id)
        return self.queryset.none()

    def create(self, request, *args, **kwargs):
        if request.user.role != 'super_admin':
            from rest_framework.response import Response
            from rest_framework import status
            return Response({'detail': 'Only super admins can create schools.'}, status=status.HTTP_403_FORBIDDEN)
        return super().create(request, *args, **kwargs)
