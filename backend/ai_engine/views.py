from rest_framework import generics, permissions, status, viewsets
from rest_framework.response import Response
from submissions.models import Submission
from .models import AIRequestLog, IngestionJob
from .serializers import AIRequestLogSerializer, IngestionJobSerializer


class TriggerEvaluationView(generics.GenericAPIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, submission_id: str, *args, **kwargs):
        submission = Submission.objects.get(id=submission_id)
        from .tasks import evaluate_submission_task

        evaluate_submission_task.delay(str(submission.id))
        return Response({'detail': 'Evaluation queued.'}, status=status.HTTP_202_ACCEPTED)


class AIRequestLogViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = AIRequestLog.objects.select_related('school', 'assignment', 'submission').all()
    serializer_class = AIRequestLogSerializer
    permission_classes = [permissions.IsAuthenticated]
    filterset_fields = ['school', 'status', 'provider']
    search_fields = ['model_name', 'error_message']
    ordering_fields = ['created_at', 'total_cost']

    def get_queryset(self):
        user = self.request.user
        if user.role == 'super_admin':
            return self.queryset
        return self.queryset.filter(school_id=user.school_id)


class IngestionJobViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = IngestionJob.objects.select_related('reference_document').all()
    serializer_class = IngestionJobSerializer
    permission_classes = [permissions.IsAuthenticated]
