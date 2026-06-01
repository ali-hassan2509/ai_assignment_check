from __future__ import annotations

from django.db import models
from core.models import TimeStampedUUIDModel
from core.utils import submission_upload_path


class SubmissionStatus(models.TextChoices):
    PENDING = 'pending', 'Pending'
    OCR_COMPLETED = 'ocr_completed', 'OCR Completed'
    EVALUATING = 'evaluating', 'Evaluating'
    EVALUATED = 'evaluated', 'Evaluated'
    FAILED = 'failed', 'Failed'


class Submission(TimeStampedUUIDModel):
    assignment = models.ForeignKey('assignments.Assignment', on_delete=models.CASCADE, related_name='submissions')
    student = models.ForeignKey('users.User', on_delete=models.CASCADE, related_name='submissions')
    file = models.FileField(upload_to=submission_upload_path, max_length=255)
    file_type = models.CharField(max_length=20)
    extracted_text = models.TextField(blank=True)
    ai_score = models.DecimalField(max_digits=5, decimal_places=2, blank=True, null=True)
    plagiarism_score = models.DecimalField(max_digits=5, decimal_places=2, blank=True, null=True)
    feedback = models.JSONField(default=dict, blank=True)
    status = models.CharField(max_length=20, choices=SubmissionStatus.choices, default=SubmissionStatus.PENDING)
    submitted_at = models.DateTimeField(auto_now_add=True)
    evaluation_completed_at = models.DateTimeField(blank=True, null=True)

    class Meta:
        ordering = ['-submitted_at']
        constraints = [
            models.UniqueConstraint(fields=['assignment', 'student'], name='unique_submission_per_assignment_student'),
        ]
        indexes = [
            models.Index(fields=['assignment', 'student']),
            models.Index(fields=['status']),
            models.Index(fields=['submitted_at']),
        ]

    def __str__(self) -> str:
        return f'{self.assignment.title} - {self.student.email}'


class EvaluationResult(TimeStampedUUIDModel):
    submission = models.OneToOneField(Submission, on_delete=models.CASCADE, related_name='evaluation')
    score = models.DecimalField(max_digits=5, decimal_places=2)
    strengths = models.JSONField(default=list, blank=True)
    weaknesses = models.JSONField(default=list, blank=True)
    recommendations = models.JSONField(default=list, blank=True)
    criterion_scores = models.JSONField(default=dict, blank=True)
    raw_response = models.JSONField(default=dict, blank=True)

    def __str__(self) -> str:
        return f'Evaluation for {self.submission_id}'


class PlagiarismReport(TimeStampedUUIDModel):
    submission = models.OneToOneField(Submission, on_delete=models.CASCADE, related_name='plagiarism_report')
    similarity_percentage = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    matched_submission = models.ForeignKey(
        Submission,
        on_delete=models.SET_NULL,
        blank=True,
        null=True,
        related_name='matched_in_plagiarism_reports',
    )
    matched_answer_key_percentage = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    details = models.JSONField(default=dict, blank=True)

    def __str__(self) -> str:
        return f'Plagiarism report for {self.submission_id}'
