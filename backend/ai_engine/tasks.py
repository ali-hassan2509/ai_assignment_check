from __future__ import annotations

import logging
from celery import shared_task
from django.utils import timezone
from assignments.models import ReferenceDocument
from submissions.models import Submission
from .services import AssignmentEvaluationService, OCRService, PineconeRAGService, PlagiarismService

logger = logging.getLogger(__name__)


@shared_task(bind=True, autoretry_for=(Exception,), retry_backoff=True, max_retries=3)
def extract_submission_text_task(self, submission_id: str) -> None:
    submission = Submission.objects.get(id=submission_id)
    try:
        submission.status = 'ocr_completed'
        submission.extracted_text = OCRService.extract_text(submission.file.path)
        submission.save(update_fields=['status', 'extracted_text', 'updated_at'])
        run_plagiarism_task.delay(submission_id)
        evaluate_submission_task.delay(submission_id)
    except Exception:
        submission.status = 'failed'
        submission.save(update_fields=['status', 'updated_at'])
        logger.exception('OCR task failed for submission %s', submission_id)
        raise


@shared_task(bind=True, autoretry_for=(Exception,), retry_backoff=True, max_retries=3)
def ingest_reference_document_task(self, reference_document_id: str) -> None:
    reference = ReferenceDocument.objects.get(id=reference_document_id)
    try:
        reference.processing_status = 'processing'
        reference.extracted_text = OCRService.extract_text(reference.file.path)
        reference.save(update_fields=['processing_status', 'extracted_text', 'updated_at'])
        PineconeRAGService().ingest_reference_document(reference)
    except Exception:
        reference.processing_status = 'failed'
        reference.save(update_fields=['processing_status', 'updated_at'])
        logger.exception('Reference ingestion task failed for document %s', reference_document_id)
        raise


@shared_task(bind=True, autoretry_for=(Exception,), retry_backoff=True, max_retries=3)
def run_plagiarism_task(self, submission_id: str) -> None:
    submission = Submission.objects.get(id=submission_id)
    PlagiarismService.run_for_submission(submission)


@shared_task(bind=True, autoretry_for=(Exception,), retry_backoff=True, max_retries=3)
def evaluate_submission_task(self, submission_id: str) -> None:
    submission = Submission.objects.select_related('assignment', 'assignment__school').get(id=submission_id)
    try:
        submission.status = 'evaluating'
        submission.save(update_fields=['status', 'updated_at'])
        AssignmentEvaluationService().evaluate(submission)
        submission.evaluation_completed_at = timezone.now()
        submission.save(update_fields=['evaluation_completed_at', 'updated_at'])
        logger.info('Evaluation completed for submission %s', submission_id)
    except Exception:
        submission.status = 'failed'
        submission.save(update_fields=['status', 'updated_at'])
        logger.exception('Evaluation task failed for submission %s', submission_id)
        raise
