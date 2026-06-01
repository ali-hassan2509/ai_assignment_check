from __future__ import annotations

from django.http import HttpResponse
from django.utils import timezone
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from .models import EvaluationResult, Submission
from .serializers import SubmissionSerializer, TeacherReviewSerializer
from .services import SubmissionReportService, SubmissionService


class SubmissionViewSet(viewsets.ModelViewSet):
    queryset = Submission.objects.select_related(
        'assignment',
        'assignment__teacher',
        'assignment__school',
        'student',
    ).prefetch_related(
        'assignment__questions',
        'assignment__reference_documents',
    ).select_related('evaluation', 'plagiarism_report').all()
    serializer_class = SubmissionSerializer
    permission_classes = [permissions.IsAuthenticated]
    filterset_fields = ['assignment', 'student', 'status']
    search_fields = ['assignment__title', 'student__email']
    ordering_fields = ['submitted_at', 'ai_score']

    def get_queryset(self):
        user = self.request.user
        if user.role == 'super_admin':
            return self.queryset
        if user.role == 'student':
            return self.queryset.filter(student=user)
        if user.school_id:
            return self.queryset.filter(assignment__school_id=user.school_id)
        return self.queryset.none()

    def perform_create(self, serializer):
        submission = serializer.save(student=self.request.user)
        SubmissionService.queue_processing(submission)

    @action(detail=True, methods=['get'])
    def report(self, request, pk=None):
        submission = self.get_object()
        pdf_bytes = SubmissionReportService.build_pdf(submission)
        filename = f"submission-report-{submission.id}.pdf"
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = f'attachment; filename="{filename}"'
        return response

    @action(detail=True, methods=['get'], url_path='plagiarism-report')
    def plagiarism_report_pdf(self, request, pk=None):
        submission = self.get_object()
        pdf_bytes = SubmissionReportService.build_plagiarism_pdf(submission)
        filename = f"plagiarism-report-{submission.id}.pdf"
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = f'attachment; filename="{filename}"'
        return response

    @action(detail=True, methods=['post'], url_path='teacher-review')
    def teacher_review(self, request, pk=None):
        submission = self.get_object()
        if request.user.role not in {'super_admin', 'school_admin', 'teacher'}:
            return Response({'detail': 'Only teaching staff can review submissions.'}, status=status.HTTP_403_FORBIDDEN)

        serializer = TeacherReviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = serializer.validated_data

        evaluation, _ = EvaluationResult.objects.update_or_create(
            submission=submission,
            defaults={
                'score': payload['ai_score'],
                'strengths': payload['strengths'],
                'weaknesses': payload['weaknesses'],
                'recommendations': payload['recommendations'],
                'criterion_scores': getattr(submission.evaluation, 'criterion_scores', {}) if hasattr(submission, 'evaluation') else {},
                'raw_response': {
                    **(getattr(submission.evaluation, 'raw_response', {}) if hasattr(submission, 'evaluation') else {}),
                    'teacher_review': {
                        'reviewed_by': request.user.email,
                        'reviewed_at': timezone.now().isoformat(),
                        'comments': payload.get('teacher_comments', ''),
                    },
                },
            },
        )

        submission.ai_score = payload['ai_score']
        submission.feedback = {
            'strengths': payload['strengths'],
            'weaknesses': payload['weaknesses'],
            'recommendations': payload['recommendations'],
            'teacher_comments': payload.get('teacher_comments', ''),
            'manual_review': True,
            'reviewed_by': request.user.email,
        }
        submission.status = 'evaluated'
        submission.evaluation_completed_at = timezone.now()
        submission.save(update_fields=['ai_score', 'feedback', 'status', 'evaluation_completed_at', 'updated_at'])

        return Response(SubmissionSerializer(submission, context={'request': request}).data, status=status.HTTP_200_OK)
