from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularRedocView, SpectacularSwaggerView
from rest_framework.decorators import api_view
from rest_framework.response import Response


@api_view(['GET'])
def health_check(request):
    return Response({'status': 'ok', 'service': 'ai_assignment_checker'})


def root_view(request):
    return JsonResponse(
        {
            'message': 'AI Assignment Checker backend is running.',
            'note': 'Do not open http://0.0.0.0:8000 in your browser. Use http://localhost:8000 instead.',
            'endpoints': {
                'health': '/api/health/',
                'swagger': '/api/docs/',
                'redoc': '/api/redoc/',
                'schema': '/api/schema/',
                'admin': '/admin/',
                'api_base': '/api/v1/',
            },
        }
    )


urlpatterns = [
    path('', root_view, name='root'),
    path('admin/', admin.site.urls),
    path('api/health/', health_check, name='health-check'),
    path('api/schema/', SpectacularAPIView.as_view(), name='schema'),
    path('api/docs/', SpectacularSwaggerView.as_view(url_name='schema'), name='swagger-ui'),
    path('api/redoc/', SpectacularRedocView.as_view(url_name='schema'), name='redoc'),
    path('api/v1/auth/', include('users.urls')),
    path('api/v1/schools/', include('schools.urls')),
    path('api/v1/assignments/', include('assignments.urls')),
    path('api/v1/submissions/', include('submissions.urls')),
    path('api/v1/ai-engine/', include('ai_engine.urls')),
    path('api/v1/analytics/', include('analytics.urls')),
    path('api/v1/billing/', include('billing.urls')),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
