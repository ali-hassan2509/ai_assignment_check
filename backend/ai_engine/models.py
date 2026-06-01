from django.db import models
from core.models import TimeStampedUUIDModel


class AIRequestLog(TimeStampedUUIDModel):
    school = models.ForeignKey('schools.School', on_delete=models.CASCADE, related_name='ai_requests')
    assignment = models.ForeignKey('assignments.Assignment', on_delete=models.SET_NULL, null=True, blank=True, related_name='ai_requests')
    submission = models.ForeignKey('submissions.Submission', on_delete=models.SET_NULL, null=True, blank=True, related_name='ai_requests')
    provider = models.CharField(max_length=50)
    model_name = models.CharField(max_length=100)
    prompt_tokens = models.PositiveIntegerField(default=0)
    completion_tokens = models.PositiveIntegerField(default=0)
    total_cost = models.DecimalField(max_digits=10, decimal_places=4, default=0)
    status = models.CharField(max_length=20, choices=[('success', 'Success'), ('failed', 'Failed')], default='success')
    error_message = models.TextField(blank=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['school', 'created_at']), models.Index(fields=['status'])]


class IngestionJob(TimeStampedUUIDModel):
    reference_document = models.OneToOneField('assignments.ReferenceDocument', on_delete=models.CASCADE, related_name='ingestion_job')
    status = models.CharField(
        max_length=20,
        choices=[('pending', 'Pending'), ('processing', 'Processing'), ('completed', 'Completed'), ('failed', 'Failed')],
        default='pending',
    )
    chunk_count = models.PositiveIntegerField(default=0)
    pinecone_namespace = models.CharField(max_length=255, blank=True)
    error_message = models.TextField(blank=True)

    def __str__(self) -> str:
        return f'Ingestion job {self.reference_document_id}'
