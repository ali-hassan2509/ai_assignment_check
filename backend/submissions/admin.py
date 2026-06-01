from django.contrib import admin
from .models import EvaluationResult, PlagiarismReport, Submission


@admin.register(Submission)
class SubmissionAdmin(admin.ModelAdmin):
    list_display = ('assignment', 'student', 'status', 'ai_score', 'plagiarism_score', 'submitted_at')
    list_filter = ('status',)
    search_fields = ('assignment__title', 'student__email')


@admin.register(EvaluationResult)
class EvaluationResultAdmin(admin.ModelAdmin):
    list_display = ('submission', 'score', 'created_at')


@admin.register(PlagiarismReport)
class PlagiarismReportAdmin(admin.ModelAdmin):
    list_display = ('submission', 'similarity_percentage', 'matched_submission')
