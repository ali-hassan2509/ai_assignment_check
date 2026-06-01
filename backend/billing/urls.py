from rest_framework.routers import DefaultRouter
from .views import SubscriptionPlanViewSet, UsageRecordViewSet

router = DefaultRouter()
router.register('plans', SubscriptionPlanViewSet, basename='subscription-plan')
router.register('usage', UsageRecordViewSet, basename='usage-record')

urlpatterns = router.urls
