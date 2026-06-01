from __future__ import annotations

from collections import Counter
from django.db.models import Avg
from assignments.models import Assignment
from schools.models import School
from submissions.models import Submission
from users.models import User, UserRole


class DashboardAnalyticsService:
    @staticmethod
    def _score_distribution(submissions) -> list[dict]:
        buckets = {
            '0-39': 0,
            '40-59': 0,
            '60-74': 0,
            '75-89': 0,
            '90-100': 0,
        }
        for score in submissions.values_list('ai_score', flat=True):
            if score is None:
                continue
            numeric = float(score)
            if numeric < 40:
                buckets['0-39'] += 1
            elif numeric < 60:
                buckets['40-59'] += 1
            elif numeric < 75:
                buckets['60-74'] += 1
            elif numeric < 90:
                buckets['75-89'] += 1
            else:
                buckets['90-100'] += 1
        return [{'label': label, 'value': value} for label, value in buckets.items()]

    @staticmethod
    def _status_distribution(submissions) -> list[dict]:
        counts = Counter(submissions.values_list('status', flat=True))
        return [{'label': label, 'value': value} for label, value in counts.items()]

    @staticmethod
    def _weak_topics(submissions) -> list[dict]:
        counter = Counter()
        for submission in submissions.select_related('evaluation'):
            evaluation = getattr(submission, 'evaluation', None)
            if not evaluation:
                continue
            raw = evaluation.raw_response or {}
            topic_coverage = raw.get('topic_coverage', {})
            for topic in topic_coverage.get('missing_topics', [])[:8]:
                counter[topic] += 1
        return [{'label': label, 'value': value} for label, value in counter.most_common(8)]

    @staticmethod
    def school_dashboard(school: School) -> dict:
        submissions = Submission.objects.filter(assignment__school=school)
        return {
            'teacher_count': User.objects.filter(school=school, role=UserRole.TEACHER).count(),
            'student_count': User.objects.filter(school=school, role=UserRole.STUDENT).count(),
            'assignment_count': Assignment.objects.filter(school=school).count(),
            'ai_usage': school.ai_requests.count(),
            'score_distribution': DashboardAnalyticsService._score_distribution(submissions),
            'status_distribution': DashboardAnalyticsService._status_distribution(submissions),
            'weak_topics': DashboardAnalyticsService._weak_topics(submissions),
        }

    @staticmethod
    def teacher_dashboard(user: User) -> dict:
        assignments = Assignment.objects.filter(teacher=user)
        submissions = Submission.objects.filter(assignment__teacher=user).select_related('evaluation')
        return {
            'total_assignments': assignments.count(),
            'total_submissions': submissions.count(),
            'average_marks': submissions.aggregate(avg=Avg('ai_score'))['avg'] or 0,
            'plagiarism_reports': submissions.filter(plagiarism_report__isnull=False).count(),
            'weak_topics': DashboardAnalyticsService._weak_topics(submissions),
            'score_distribution': DashboardAnalyticsService._score_distribution(submissions),
            'status_distribution': DashboardAnalyticsService._status_distribution(submissions),
        }

    @staticmethod
    def student_dashboard(user: User) -> dict:
        submissions = Submission.objects.filter(student=user).select_related('assignment', 'evaluation')
        scores = [float(score) for score in submissions.values_list('ai_score', flat=True) if score is not None]
        average_score = round(sum(scores) / len(scores), 2) if scores else 0
        progress = [
            {
                'label': item['assignment__title'],
                'value': float(item['ai_score']) if item['ai_score'] is not None else 0,
                'status': item['status'],
            }
            for item in submissions.values('assignment__title', 'ai_score', 'status')
        ]
        return {
            'assignment_history': list(
                submissions.values('assignment__title', 'submitted_at', 'ai_score', 'status')
            ),
            'scores': scores,
            'average_score': average_score,
            'ai_feedback': list(submissions.values('assignment__title', 'feedback', 'status')),
            'recommendations': [],
            'progress': progress,
            'status_distribution': DashboardAnalyticsService._status_distribution(submissions),
        }
