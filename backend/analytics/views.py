from rest_framework import permissions
from rest_framework.response import Response
from rest_framework.views import APIView
from .services import DashboardAnalyticsService


class SchoolDashboardView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response(DashboardAnalyticsService.school_dashboard(request.user.school))


class TeacherDashboardView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response(DashboardAnalyticsService.teacher_dashboard(request.user))


class StudentDashboardView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response(DashboardAnalyticsService.student_dashboard(request.user))
