from __future__ import annotations

from pathlib import Path
from django.utils import timezone
from rest_framework import serializers
from core.utils import validate_upload_file
from assignments.models import Assignment
from .models import EvaluationResult, PlagiarismReport, Submission


class EvaluationResultSerializer(serializers.ModelSerializer):
    class Meta:
        model = EvaluationResult
        fields = ['id', 'score', 'strengths', 'weaknesses', 'recommendations', 'criterion_scores', 'raw_response', 'created_at']


class PlagiarismReportSerializer(serializers.ModelSerializer):
    class Meta:
        model = PlagiarismReport
        fields = ['id', 'similarity_percentage', 'matched_submission', 'matched_answer_key_percentage', 'details', 'created_at']


class TeacherReviewSerializer(serializers.Serializer):
    ai_score = serializers.DecimalField(max_digits=5, decimal_places=2)
    strengths = serializers.ListField(child=serializers.CharField(), allow_empty=True)
    weaknesses = serializers.ListField(child=serializers.CharField(), allow_empty=True)
    recommendations = serializers.ListField(child=serializers.CharField(), allow_empty=True)
    teacher_comments = serializers.CharField(required=False, allow_blank=True)


class SubmissionSerializer(serializers.ModelSerializer):
    evaluation = EvaluationResultSerializer(read_only=True)
    plagiarism_report = PlagiarismReportSerializer(read_only=True)
    assignment_title = serializers.CharField(source='assignment.title', read_only=True)
    student_name = serializers.CharField(source='student.get_full_name', read_only=True)
    student_email = serializers.CharField(source='student.email', read_only=True)

    class Meta:
        model = Submission
        fields = [
            'id',
            'assignment',
            'assignment_title',
            'student',
            'student_name',
            'student_email',
            'file',
            'file_type',
            'extracted_text',
            'ai_score',
            'plagiarism_score',
            'feedback',
            'status',
            'submitted_at',
            'evaluation_completed_at',
            'evaluation',
            'plagiarism_report',
            'created_at',
            'updated_at',
        ]
        read_only_fields = [
            'student',
            'file_type',
            'extracted_text',
            'ai_score',
            'plagiarism_score',
            'feedback',
            'status',
            'assignment_title',
            'student_name',
            'student_email',
        ]

    def validate_assignment(self, assignment: Assignment):
        request = self.context['request']
        user = request.user

        if user.role == 'student':
            if assignment.school_id != user.school_id:
                raise serializers.ValidationError('You can only submit assignments from your own school.')
            if assignment.status != 'published':
                raise serializers.ValidationError('Students can only submit published assignments.')

        if user.role in {'teacher', 'school_admin'} and user.school_id and assignment.school_id != user.school_id:
            raise serializers.ValidationError('You can only manage submissions within your own school.')

        return assignment

    def validate_file(self, value):
        validate_upload_file(value)
        return value

    def create(self, validated_data):
        request = self.context['request']
        student = request.user
        assignment = validated_data['assignment']
        file_obj = validated_data['file']
        file_type = Path(file_obj.name).suffix.lower().lstrip('.')

        existing = Submission.objects.filter(assignment=assignment, student=student).first()
        if existing:
            if hasattr(existing, 'evaluation'):
                existing.evaluation.delete()
            if hasattr(existing, 'plagiarism_report'):
                existing.plagiarism_report.delete()

            existing.file = file_obj
            existing.file_type = file_type
            existing.extracted_text = ''
            existing.ai_score = None
            existing.plagiarism_score = None
            existing.feedback = {}
            existing.status = 'pending'
            existing.evaluation_completed_at = None
            existing.submitted_at = timezone.now()
            existing.save(
                update_fields=[
                    'file',
                    'file_type',
                    'extracted_text',
                    'ai_score',
                    'plagiarism_score',
                    'feedback',
                    'status',
                    'evaluation_completed_at',
                    'submitted_at',
                    'updated_at',
                ]
            )
            return existing

        validated_data['student'] = student
        validated_data['file_type'] = file_type
        validated_data['status'] = 'pending'
        return super().create(validated_data)
