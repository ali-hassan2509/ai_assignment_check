from __future__ import annotations

import io
import logging
from pathlib import Path

from django.utils import timezone
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from .models import Submission

logger = logging.getLogger(__name__)


class SubmissionService:
    @staticmethod
    def queue_processing(submission: Submission) -> Submission:
        submission.file_type = Path(submission.file.name).suffix.lower().lstrip('.')
        submission.status = 'pending'
        submission.extracted_text = ''
        submission.ai_score = None
        submission.plagiarism_score = None
        submission.feedback = {}
        submission.evaluation_completed_at = None
        submission.submitted_at = timezone.now()
        submission.save(
            update_fields=[
                'file_type',
                'status',
                'extracted_text',
                'ai_score',
                'plagiarism_score',
                'feedback',
                'evaluation_completed_at',
                'submitted_at',
                'updated_at',
            ]
        )

        from ai_engine.tasks import extract_submission_text_task

        extract_submission_text_task.delay(str(submission.id))
        logger.info('Queued OCR processing for submission %s', submission.id)
        return submission

    @staticmethod
    def mark_evaluation_complete(submission: Submission, score: float, feedback: dict) -> Submission:
        submission.ai_score = score
        submission.feedback = feedback
        submission.status = 'evaluated'
        submission.evaluation_completed_at = timezone.now()
        submission.save(update_fields=['ai_score', 'feedback', 'status', 'evaluation_completed_at', 'updated_at'])
        return submission


class SubmissionReportService:
    @staticmethod
    def _bullet_lines(items) -> list[str]:
        if not items:
            return ['Not available']
        return [f'• {item}' for item in items]

    @staticmethod
    def _build_document(title: str, story: list) -> bytes:
        buffer = io.BytesIO()
        doc = SimpleDocTemplate(
            buffer,
            pagesize=A4,
            rightMargin=1.6 * cm,
            leftMargin=1.6 * cm,
            topMargin=1.4 * cm,
            bottomMargin=1.4 * cm,
        )
        doc.build(story)
        pdf_bytes = buffer.getvalue()
        buffer.close()
        return pdf_bytes

    @staticmethod
    def build_pdf(submission: Submission) -> bytes:
        styles = getSampleStyleSheet()
        title_style = styles['Heading1']
        heading_style = styles['Heading2']
        body_style = styles['BodyText']
        body_style.leading = 15
        small_style = ParagraphStyle('Small', parent=styles['BodyText'], fontSize=9, leading=12, textColor=colors.HexColor('#475569'))

        evaluation = getattr(submission, 'evaluation', None)
        plagiarism = getattr(submission, 'plagiarism_report', None)
        raw = evaluation.raw_response if evaluation else {}
        question_breakdown = raw.get('question_breakdown', {}) if isinstance(raw, dict) else {}
        rubric_breakdown = raw.get('rubric_breakdown', {}) if isinstance(raw, dict) else {}
        topic_coverage = raw.get('topic_coverage', {}) if isinstance(raw, dict) else {}
        grammar_analysis = raw.get('grammar_analysis', {}) if isinstance(raw, dict) else {}

        story = [
            Paragraph('AI Assignment Checker Report', title_style),
            Paragraph('Automated evaluation report for a single assignment submission.', small_style),
            Spacer(1, 0.35 * cm),
        ]

        summary_table = Table(
            [
                ['Student', submission.student.get_full_name() or submission.student.email],
                ['Email', submission.student.email],
                ['Assignment', submission.assignment.title],
                ['Submitted at', submission.submitted_at.strftime('%Y-%m-%d %H:%M') if submission.submitted_at else '—'],
                ['Status', submission.status],
                ['AI Score', str(submission.ai_score if submission.ai_score is not None else 'Pending')],
                ['Plagiarism Score', str(submission.plagiarism_score if submission.plagiarism_score is not None else 'Pending')],
            ],
            colWidths=[4.2 * cm, 11.8 * cm],
        )
        summary_table.setStyle(
            TableStyle(
                [
                    ('BACKGROUND', (0, 0), (0, -1), colors.HexColor('#f8fafc')),
                    ('TEXTCOLOR', (0, 0), (-1, -1), colors.HexColor('#0f172a')),
                    ('GRID', (0, 0), (-1, -1), 0.4, colors.HexColor('#cbd5e1')),
                    ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                    ('PADDING', (0, 0), (-1, -1), 6),
                ]
            )
        )
        story.extend([summary_table, Spacer(1, 0.4 * cm)])

        criterion_rows = [['Criterion', 'Score']]
        if evaluation and evaluation.criterion_scores:
            for key, value in evaluation.criterion_scores.items():
                criterion_rows.append([key.replace('_', ' ').title(), str(value)])
        else:
            criterion_rows.append(['Not available', '—'])

        story.extend([
            Paragraph('Criterion Scores', heading_style),
            Table(criterion_rows, colWidths=[10 * cm, 6 * cm], style=TableStyle([
                ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#dbeafe')),
                ('GRID', (0, 0), (-1, -1), 0.4, colors.HexColor('#cbd5e1')),
                ('PADDING', (0, 0), (-1, -1), 6),
            ])),
            Spacer(1, 0.35 * cm),
        ])

        story.extend([
            Paragraph('Strengths', heading_style),
            Paragraph('<br/>'.join(SubmissionReportService._bullet_lines(evaluation.strengths if evaluation else [])), body_style),
            Spacer(1, 0.2 * cm),
            Paragraph('Weaknesses', heading_style),
            Paragraph('<br/>'.join(SubmissionReportService._bullet_lines(evaluation.weaknesses if evaluation else [])), body_style),
            Spacer(1, 0.2 * cm),
            Paragraph('Recommendations', heading_style),
            Paragraph('<br/>'.join(SubmissionReportService._bullet_lines(evaluation.recommendations if evaluation else [])), body_style),
            Spacer(1, 0.3 * cm),
        ])

        question_rows = [['Question', 'Marks', 'Awarded', 'Coverage', 'Feedback']]
        for item in question_breakdown.get('items', [])[:20]:
            question_rows.append([
                f"Q{item.get('question_number')}",
                str(item.get('marks', '—')),
                str(item.get('awarded_marks', '—')),
                f"{round(float(item.get('score_ratio', 0)) * 100)}%",
                item.get('feedback', '—'),
            ])
        if len(question_rows) == 1:
            question_rows.append(['Not available', '—', '—', '—', 'No per-question breakdown available'])

        story.extend([
            Paragraph('Per-Question Breakdown', heading_style),
            Table(question_rows, colWidths=[1.6 * cm, 2.2 * cm, 2.2 * cm, 2.3 * cm, 7.7 * cm], style=TableStyle([
                ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#dcfce7')),
                ('GRID', (0, 0), (-1, -1), 0.4, colors.HexColor('#cbd5e1')),
                ('PADDING', (0, 0), (-1, -1), 5),
                ('VALIGN', (0, 0), (-1, -1), 'TOP'),
            ])),
            Spacer(1, 0.35 * cm),
        ])

        rubric_rows = [['Rubric Criterion', 'Matched', 'Coverage']]
        for item in rubric_breakdown.get('items', [])[:12]:
            rubric_rows.append([
                item.get('criterion', '—'),
                'Yes' if item.get('matched') else 'No',
                f"{round(float(item.get('coverage_ratio', 0)) * 100)}%",
            ])
        if len(rubric_rows) == 1:
            rubric_rows.append(['No rubric available', '—', '—'])

        story.extend([
            Paragraph('Rubric Alignment', heading_style),
            Table(rubric_rows, colWidths=[11 * cm, 2.2 * cm, 2.8 * cm], style=TableStyle([
                ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#fef3c7')),
                ('GRID', (0, 0), (-1, -1), 0.4, colors.HexColor('#cbd5e1')),
                ('PADDING', (0, 0), (-1, -1), 5),
            ])),
            Spacer(1, 0.35 * cm),
        ])

        covered_topics = ', '.join(topic_coverage.get('covered_topics', [])[:10]) or 'None recorded'
        missing_topics = ', '.join(topic_coverage.get('missing_topics', [])[:10]) or 'None recorded'
        story.extend([
            Paragraph('Topic Coverage', heading_style),
            Paragraph(f"Covered topics: {covered_topics}", body_style),
            Paragraph(f"Missing topics: {missing_topics}", body_style),
            Spacer(1, 0.2 * cm),
            Paragraph('Grammar Analysis', heading_style),
            Paragraph(
                f"Grammar score: {grammar_analysis.get('score', '—')} / 10<br/>"
                f"Word count: {grammar_analysis.get('word_count', '—')}<br/>"
                f"Average sentence length: {grammar_analysis.get('avg_sentence_length', '—')}",
                body_style,
            ),
            Paragraph('<br/>'.join(SubmissionReportService._bullet_lines(grammar_analysis.get('notes', []))), body_style),
            Spacer(1, 0.3 * cm),
        ])

        if plagiarism:
            story.extend([
                Paragraph('Plagiarism Analysis', heading_style),
                Paragraph(
                    f"Submission similarity: {plagiarism.similarity_percentage}%<br/>"
                    f"Answer key similarity: {plagiarism.matched_answer_key_percentage}%",
                    body_style,
                ),
                Spacer(1, 0.2 * cm),
            ])

        story.extend([
            Paragraph('Extracted Submission Text (Excerpt)', heading_style),
            Paragraph((submission.extracted_text or 'No extracted text available.')[:3000].replace('\n', '<br/>'), body_style),
        ])

        return SubmissionReportService._build_document('AI Assignment Checker Report', story)

    @staticmethod
    def build_plagiarism_pdf(submission: Submission) -> bytes:
        styles = getSampleStyleSheet()
        title_style = styles['Heading1']
        heading_style = styles['Heading2']
        body_style = styles['BodyText']

        plagiarism = getattr(submission, 'plagiarism_report', None)
        story = [
            Paragraph('Plagiarism Analysis Report', title_style),
            Paragraph(f"Assignment: {submission.assignment.title}", body_style),
            Paragraph(f"Student: {submission.student.get_full_name() or submission.student.email}", body_style),
            Spacer(1, 0.35 * cm),
        ]

        if plagiarism:
            matched_submission = plagiarism.matched_submission
            details_rows = [
                ['Submission Similarity', f"{plagiarism.similarity_percentage}%"],
                ['Answer Key Similarity', f"{plagiarism.matched_answer_key_percentage}%"],
                ['Matched Submission', str(matched_submission.id) if matched_submission else 'None'],
            ]
            table = Table(details_rows, colWidths=[5.5 * cm, 10.5 * cm])
            table.setStyle(
                TableStyle([
                    ('BACKGROUND', (0, 0), (0, -1), colors.HexColor('#f8fafc')),
                    ('GRID', (0, 0), (-1, -1), 0.4, colors.HexColor('#cbd5e1')),
                    ('PADDING', (0, 0), (-1, -1), 6),
                ])
            )
            story.extend([table, Spacer(1, 0.3 * cm)])
            story.extend([
                Paragraph('Detailed Notes', heading_style),
                Paragraph(str(plagiarism.details or {}), body_style),
                Spacer(1, 0.3 * cm),
            ])
        else:
            story.append(Paragraph('No plagiarism report is available for this submission yet.', body_style))

        story.extend([
            Paragraph('Extracted Submission Text (Excerpt)', heading_style),
            Paragraph((submission.extracted_text or 'No extracted text available.')[:2500].replace('\n', '<br/>'), body_style),
        ])
        return SubmissionReportService._build_document('Plagiarism Analysis Report', story)
