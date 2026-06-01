from django.urls import path
from rest_framework.routers import DefaultRouter
from .views import AIRequestLogViewSet, IngestionJobViewSet, TriggerEvaluationView

router = DefaultRouter()
router.register('requests', AIRequestLogViewSet, basename='ai-request-log')
router.register('ingestions', IngestionJobViewSet, basename='ingestion-job')

urlpatterns = [
    path('evaluate/<uuid:submission_id>/', TriggerEvaluationView.as_view(), name='trigger-evaluation'),
] + router.urls
