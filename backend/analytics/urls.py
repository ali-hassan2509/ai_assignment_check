from django.urls import path
from .views import SchoolDashboardView, StudentDashboardView, TeacherDashboardView

urlpatterns = [
    path('school/', SchoolDashboardView.as_view(), name='school-dashboard'),
    path('teacher/', TeacherDashboardView.as_view(), name='teacher-dashboard'),
    path('student/', StudentDashboardView.as_view(), name='student-dashboard'),
]
