from __future__ import annotations

from django.db import models
from core.models import TimeStampedUUIDModel
from core.utils import assignment_reference_upload_path


class AssignmentStatus(models.TextChoices):
    DRAFT = 'draft', 'Draft'
    PUBLISHED = 'published', 'Published'
    CLOSED = 'closed', 'Closed'


class Assignment(TimeStampedUUIDModel):
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    total_marks = models.PositiveIntegerField()
    due_date = models.DateTimeField()
    teacher = models.ForeignKey('users.User', on_delete=models.CASCADE, related_name='assignments')
    school = models.ForeignKey('schools.School', on_delete=models.CASCADE, related_name='assignments')
    answer_key = models.TextField(blank=True)
    grading_rubric = models.TextField(blank=True)
    status = models.CharField(max_length=20, choices=AssignmentStatus.choices, default=AssignmentStatus.DRAFT)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['school', 'teacher']),
            models.Index(fields=['due_date']),
            models.Index(fields=['status']),
        ]

    def __str__(self) -> str:
        return self.title


class AssignmentQuestion(TimeStampedUUIDModel):
    assignment = models.ForeignKey(Assignment, on_delete=models.CASCADE, related_name='questions')
    question_number = models.PositiveIntegerField()
    prompt = models.TextField()
    marks = models.PositiveIntegerField()
    expected_answer = models.TextField(blank=True)

    class Meta:
        ordering = ['question_number']
        constraints = [
            models.UniqueConstraint(fields=['assignment', 'question_number'], name='unique_assignment_question_number'),
        ]
        indexes = [models.Index(fields=['assignment', 'question_number'])]

    def __str__(self) -> str:
        return f'{self.assignment.title} - Q{self.question_number}'


class ReferenceDocument(TimeStampedUUIDModel):
    assignment = models.ForeignKey(Assignment, on_delete=models.CASCADE, related_name='reference_documents')
    uploaded_by = models.ForeignKey('users.User', on_delete=models.CASCADE, related_name='uploaded_reference_documents')
    file = models.FileField(upload_to=assignment_reference_upload_path, max_length=255)
    original_filename = models.CharField(max_length=255)
    extracted_text = models.TextField(blank=True)
    vector_namespace = models.CharField(max_length=255, blank=True)
    processing_status = models.CharField(
        max_length=20,
        choices=[('pending', 'Pending'), ('processing', 'Processing'), ('completed', 'Completed'), ('failed', 'Failed')],
        default='pending',
    )
    chapter = models.CharField(max_length=255, blank=True)
    metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['assignment', 'processing_status'])]

    def __str__(self) -> str:
        return self.original_filename
