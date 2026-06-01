from django.contrib import admin
from .models import Assignment, AssignmentQuestion, ReferenceDocument


class AssignmentQuestionInline(admin.TabularInline):
    model = AssignmentQuestion
    extra = 1


@admin.register(Assignment)
class AssignmentAdmin(admin.ModelAdmin):
    list_display = ('title', 'school', 'teacher', 'total_marks', 'due_date', 'status')
    list_filter = ('school', 'status')
    search_fields = ('title', 'description')
    inlines = [AssignmentQuestionInline]


@admin.register(ReferenceDocument)
class ReferenceDocumentAdmin(admin.ModelAdmin):
    list_display = ('original_filename', 'assignment', 'uploaded_by', 'processing_status', 'created_at')
    list_filter = ('processing_status',)
