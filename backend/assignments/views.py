from __future__ import annotations

from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from .models import Assignment, ReferenceDocument
from .serializers import AssignmentSerializer, ReferenceDocumentSerializer
from .services import AssignmentService


class AssignmentViewSet(viewsets.ModelViewSet):
    queryset = Assignment.objects.select_related('teacher', 'school').prefetch_related('questions', 'reference_documents').all()
    serializer_class = AssignmentSerializer
    permission_classes = [permissions.IsAuthenticated]
    filterset_fields = ['school', 'teacher', 'status']
    search_fields = ['title', 'description']
    ordering_fields = ['due_date', 'created_at', 'title']

    def get_queryset(self):
        user = self.request.user
        queryset = self.queryset
        if user.role == 'super_admin':
            return queryset
        if user.school_id:
            queryset = queryset.filter(school_id=user.school_id)
        if user.role == 'teacher':
            return queryset.filter(teacher=user)
        if user.role == 'student':
            return queryset.filter(status='published')
        return queryset

    def perform_create(self, serializer):
        user = self.request.user
        serializer.save(teacher=user, school=user.school)

    @action(detail=True, methods=['post'])
    def publish(self, request, pk=None):
        assignment = self.get_object()
        AssignmentService.publish_assignment(assignment)
        return Response(self.get_serializer(assignment).data, status=status.HTTP_200_OK)


class ReferenceDocumentViewSet(viewsets.ModelViewSet):
    queryset = ReferenceDocument.objects.select_related('assignment', 'uploaded_by').all()
    serializer_class = ReferenceDocumentSerializer
    permission_classes = [permissions.IsAuthenticated]
    filterset_fields = ['assignment', 'processing_status']
    search_fields = ['original_filename', 'chapter']
    ordering_fields = ['created_at']

    def get_queryset(self):
        user = self.request.user
        if user.role == 'super_admin':
            return self.queryset
        return self.queryset.filter(assignment__school_id=user.school_id)

    def perform_create(self, serializer):
        reference = serializer.save()
        from ai_engine.tasks import ingest_reference_document_task

        ingest_reference_document_task.delay(str(reference.id))
