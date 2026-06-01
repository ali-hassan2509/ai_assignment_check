from django.contrib import admin
from .models import EmailNotificationLog


@admin.register(EmailNotificationLog)
class EmailNotificationLogAdmin(admin.ModelAdmin):
    list_display = ('subject', 'recipient', 'status', 'created_at')
    list_filter = ('status',)
