from rest_framework.routers import DefaultRouter
from .views import AssignmentViewSet, ReferenceDocumentViewSet

router = DefaultRouter()
router.register('items', AssignmentViewSet, basename='assignment')
router.register('references', ReferenceDocumentViewSet, basename='reference-document')

urlpatterns = router.urls
