from __future__ import annotations

from rest_framework import serializers
from core.utils import validate_upload_file
from .models import Assignment, AssignmentQuestion, ReferenceDocument


class AssignmentQuestionSerializer(serializers.ModelSerializer):
    class Meta:
        model = AssignmentQuestion
        fields = ['id', 'question_number', 'prompt', 'marks', 'expected_answer', 'created_at', 'updated_at']


class ReferenceDocumentSerializer(serializers.ModelSerializer):
    class Meta:
        model = ReferenceDocument
        fields = [
            'id',
            'assignment',
            'uploaded_by',
            'file',
            'original_filename',
            'extracted_text',
            'vector_namespace',
            'processing_status',
            'chapter',
            'metadata',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['uploaded_by', 'original_filename', 'extracted_text', 'vector_namespace', 'processing_status']

    def validate_file(self, value):
        validate_upload_file(value)
        return value

    def create(self, validated_data):
        validated_data['uploaded_by'] = self.context['request'].user
        validated_data['original_filename'] = validated_data['file'].name
        return super().create(validated_data)


class AssignmentSerializer(serializers.ModelSerializer):
    questions = AssignmentQuestionSerializer(many=True, required=False)
    reference_documents = ReferenceDocumentSerializer(many=True, read_only=True)
    teacher_name = serializers.CharField(source='teacher.get_full_name', read_only=True)

    class Meta:
        model = Assignment
        fields = [
            'id',
            'title',
            'description',
            'total_marks',
            'due_date',
            'teacher',
            'teacher_name',
            'school',
            'answer_key',
            'grading_rubric',
            'status',
            'questions',
            'reference_documents',
            'created_at',
            'updated_at',
        ]

    def create(self, validated_data):
        questions = validated_data.pop('questions', [])
        assignment = Assignment.objects.create(**validated_data)
        for question in questions:
            AssignmentQuestion.objects.create(assignment=assignment, **question)
        return assignment

    def update(self, instance, validated_data):
        questions = validated_data.pop('questions', None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        if questions is not None:
            instance.questions.all().delete()
            for question in questions:
                AssignmentQuestion.objects.create(assignment=instance, **question)
        return instance
