from __future__ import annotations

import json
import logging
import re
import shutil
import subprocess
import tempfile
from collections import Counter
from pathlib import Path
from typing import Any

import pdfplumber
import pytesseract
from django.conf import settings
from django.db import transaction
from docx import Document as DocxDocument
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from assignments.models import AssignmentQuestion, ReferenceDocument
from submissions.models import EvaluationResult, PlagiarismReport, Submission
from .models import AIRequestLog, IngestionJob

logger = logging.getLogger(__name__)

STOPWORDS = {
    'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'has', 'have', 'if', 'in', 'into', 'is',
    'it', 'its', 'of', 'on', 'or', 'that', 'the', 'their', 'there', 'these', 'this', 'to', 'was', 'were', 'with',
    'you', 'your', 'will', 'can', 'should', 'may', 'than', 'then', 'also', 'about', 'such', 'using', 'used',
    'which', 'what', 'when', 'where', 'why', 'how', 'not', 'but', 'they', 'them', 'our', 'we', 'he', 'she',
}

DEFAULT_CRITERIA_WEIGHTS = {
    'correctness': 20,
    'completeness': 15,
    'concept_understanding': 15,
    'technical_accuracy': 15,
    'grammar': 10,
    'examples': 5,
    'rubric_alignment': 10,
    'topic_coverage': 10,
}

try:
    from langchain_text_splitters import RecursiveCharacterTextSplitter
except Exception:  # pragma: no cover
    class RecursiveCharacterTextSplitter:  # type: ignore[override]
        def __init__(self, chunk_size: int = 1200, chunk_overlap: int = 200) -> None:
            self.chunk_size = chunk_size
            self.chunk_overlap = chunk_overlap

        def split_text(self, text: str) -> list[str]:
            if not text:
                return []
            chunks: list[str] = []
            start = 0
            step = max(1, self.chunk_size - self.chunk_overlap)
            while start < len(text):
                end = start + self.chunk_size
                chunks.append(text[start:end])
                start += step
            return chunks

try:
    from langchain_openai import ChatOpenAI, OpenAIEmbeddings
except Exception:  # pragma: no cover
    ChatOpenAI = None  # type: ignore[assignment]
    OpenAIEmbeddings = None  # type: ignore[assignment]

try:
    from langchain_google_genai import ChatGoogleGenerativeAI
except Exception:  # pragma: no cover
    ChatGoogleGenerativeAI = None  # type: ignore[assignment]

try:
    from openai import OpenAI
except Exception:  # pragma: no cover
    OpenAI = None  # type: ignore[assignment]

try:
    from google import genai as google_genai
except Exception:  # pragma: no cover
    google_genai = None  # type: ignore[assignment]

try:
    from pinecone import Pinecone, ServerlessSpec
except Exception:  # pragma: no cover
    Pinecone = None  # type: ignore[assignment]
    ServerlessSpec = None  # type: ignore[assignment]


class OCRService:
    @staticmethod
    def extract_pdf_pages(file_path: str) -> list[dict[str, Any]]:
        pages: list[dict[str, Any]] = []
        try:
            with pdfplumber.open(file_path) as pdf:
                for index, page in enumerate(pdf.pages, start=1):
                    pages.append(
                        {
                            'page': index,
                            'text': (page.extract_text() or '').strip(),
                        }
                    )
        except Exception:
            logger.exception('PDF page extraction failed for %s', file_path)
        return pages

    @staticmethod
    def _extract_pdf_text_with_ocr(file_path: str) -> tuple[str, list[dict[str, Any]]]:
        pdftoppm_binary = shutil.which('pdftoppm')
        if not pdftoppm_binary:
            return '', []

        with tempfile.TemporaryDirectory(prefix='pdf_ocr_') as temp_dir:
            output_prefix = str(Path(temp_dir) / 'page')
            try:
                subprocess.run(
                    [pdftoppm_binary, '-png', file_path, output_prefix],
                    check=True,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                )
            except Exception:
                logger.exception('pdftoppm conversion failed for %s', file_path)
                return '', []

            text_parts: list[str] = []
            pages: list[dict[str, Any]] = []
            for index, image_path in enumerate(sorted(Path(temp_dir).glob('page-*.png')), start=1):
                try:
                    text = pytesseract.image_to_string(str(image_path)).strip()
                    pages.append({'page': index, 'text': text})
                    if text:
                        text_parts.append(text)
                except Exception:
                    logger.exception('Tesseract OCR failed for converted page %s', image_path)

            return '\n'.join(text_parts).strip(), pages

    @staticmethod
    def extract_text(file_path: str) -> str:
        path = Path(file_path)
        suffix = path.suffix.lower()

        if suffix == '.pdf':
            pages = OCRService.extract_pdf_pages(file_path)
            direct_text = '\n'.join(page['text'] for page in pages if page.get('text')).strip()
            if direct_text:
                return direct_text
            ocr_text, _ = OCRService._extract_pdf_text_with_ocr(file_path)
            return ocr_text.strip()

        if suffix == '.docx':
            document = DocxDocument(file_path)
            return '\n'.join(paragraph.text for paragraph in document.paragraphs).strip()

        if suffix in {'.png', '.jpg', '.jpeg'}:
            try:
                return pytesseract.image_to_string(file_path).strip()
            except Exception as exc:
                logger.exception('OCR extraction failed for %s', file_path)
                raise RuntimeError('OCR extraction failed') from exc

        try:
            return path.read_text(encoding='utf-8').strip()
        except Exception as exc:
            logger.exception('Unsupported or unreadable file: %s', file_path)
            raise RuntimeError('Unsupported or unreadable file format') from exc


class PineconeRAGService:
    def __init__(self) -> None:
        self.pc = None
        self.embeddings = None

        if settings.PINECONE_API_KEY and Pinecone is not None:
            self.pc = Pinecone(api_key=settings.PINECONE_API_KEY)

        if settings.OPENAI_API_KEY and OpenAIEmbeddings is not None:
            self.embeddings = OpenAIEmbeddings(
                api_key=settings.OPENAI_API_KEY,
                model=settings.OPENAI_EMBEDDING_MODEL,
            )

    @staticmethod
    def _tokenize(text: str) -> list[str]:
        return re.findall(r"[A-Za-z][A-Za-z0-9_+-]+", (text or '').lower())

    def _content_tokens(self, text: str) -> set[str]:
        return {token for token in self._tokenize(text) if token not in STOPWORDS and len(token) > 2}

    def ensure_index(self) -> None:
        if not self.pc or not ServerlessSpec:
            return

        try:
            listed = self.pc.list_indexes()
            existing_indexes = set()
            for item in listed:
                if isinstance(item, dict):
                    existing_indexes.add(item.get('name'))
                else:
                    existing_indexes.add(getattr(item, 'name', None))

            if settings.PINECONE_INDEX not in existing_indexes:
                self.pc.create_index(
                    name=settings.PINECONE_INDEX,
                    dimension=3072,
                    metric='cosine',
                    spec=ServerlessSpec(cloud=settings.PINECONE_CLOUD, region=settings.PINECONE_REGION),
                )
        except Exception:
            logger.exception('Failed to ensure Pinecone index.')

    def _extract_reference_pages(self, reference_document: ReferenceDocument) -> list[dict[str, Any]]:
        file_path = reference_document.file.path
        suffix = Path(file_path).suffix.lower()
        chapter = reference_document.chapter or reference_document.metadata.get('chapter') or 'General'

        if suffix == '.pdf':
            pages = OCRService.extract_pdf_pages(file_path)
            if not any(page.get('text') for page in pages):
                _, pages = OCRService._extract_pdf_text_with_ocr(file_path)
            return [
                {
                    'chapter': chapter,
                    'page': page.get('page', index + 1),
                    'text': page.get('text', ''),
                    'source': reference_document.original_filename,
                }
                for index, page in enumerate(pages)
                if page.get('text')
            ]

        if suffix == '.docx':
            document = DocxDocument(file_path)
            paragraphs = [paragraph.text.strip() for paragraph in document.paragraphs if paragraph.text.strip()]
            return [
                {
                    'chapter': chapter,
                    'page': index + 1,
                    'text': text,
                    'source': reference_document.original_filename,
                }
                for index, text in enumerate(paragraphs)
            ]

        extracted_text = reference_document.extracted_text or OCRService.extract_text(file_path)
        return [
            {
                'chapter': chapter,
                'page': 1,
                'text': extracted_text,
                'source': reference_document.original_filename,
            }
        ] if extracted_text else []

    def ingest_reference_document(self, reference_document: ReferenceDocument) -> IngestionJob:
        job, _ = IngestionJob.objects.get_or_create(reference_document=reference_document)
        job.status = 'processing'
        job.error_message = ''
        job.save(update_fields=['status', 'error_message', 'updated_at'])

        try:
            splitter = RecursiveCharacterTextSplitter(chunk_size=1200, chunk_overlap=200)
            chunks = splitter.split_text(reference_document.extracted_text)
            pages = self._extract_reference_pages(reference_document)
            job.chunk_count = len(chunks)
            job.pinecone_namespace = f'assignment-{reference_document.assignment_id}'

            if self.pc and self.embeddings and chunks:
                self.ensure_index()

            metadata = reference_document.metadata or {}
            metadata.update(
                {
                    'chapter': reference_document.chapter or metadata.get('chapter') or 'General',
                    'page_count': len(pages),
                    'pages': [
                        {
                            'chapter': page['chapter'],
                            'page': page['page'],
                            'text': page['text'][:1600],
                            'source': page['source'],
                        }
                        for page in pages
                    ],
                }
            )
            reference_document.metadata = metadata

            job.status = 'completed'
            job.save(update_fields=['chunk_count', 'pinecone_namespace', 'status', 'updated_at'])

            reference_document.vector_namespace = job.pinecone_namespace
            reference_document.processing_status = 'completed'
            reference_document.save(update_fields=['vector_namespace', 'processing_status', 'metadata', 'updated_at'])
            return job
        except Exception as exc:
            logger.exception('Reference ingestion failed for %s', reference_document.id)
            job.status = 'failed'
            job.error_message = str(exc)
            job.save(update_fields=['status', 'error_message', 'updated_at'])
            reference_document.processing_status = 'failed'
            reference_document.save(update_fields=['processing_status', 'updated_at'])
            raise

    def retrieve_context(self, submission: Submission) -> str:
        submission_tokens = self._content_tokens(submission.extracted_text)
        page_candidates: list[tuple[float, dict[str, Any]]] = []
        fallback_blocks: list[str] = []

        for reference in submission.assignment.reference_documents.all():
            metadata = reference.metadata or {}
            pages = metadata.get('pages') or []
            if pages:
                for page in pages:
                    page_text = page.get('text', '')
                    page_tokens = self._content_tokens(page_text)
                    overlap = (len(page_tokens & submission_tokens) / len(page_tokens)) if page_tokens else 0.0
                    similarity = PlagiarismService.calculate_similarity(submission.extracted_text, page_text) / 100 if page_text else 0.0
                    score = (overlap * 0.6) + (similarity * 0.4)
                    page_candidates.append((score, page))
            else:
                chapter = reference.chapter or 'General'
                fallback_blocks.append(f"Chapter {chapter}:\n{reference.extracted_text}")

        selected_pages = [page for _, page in sorted(page_candidates, key=lambda item: item[0], reverse=True)[:4] if page.get('text')]
        if selected_pages:
            context_parts = [
                f"Source: {page.get('source', 'Reference')} | Chapter: {page.get('chapter', 'General')} | Page: {page.get('page', '—')}\n{page.get('text', '')}"
                for page in selected_pages
            ]
            return '\n\n'.join(context_parts)[:8000]

        text_blocks = [submission.assignment.answer_key, submission.assignment.grading_rubric, *fallback_blocks]
        return '\n\n'.join(filter(None, text_blocks))[:8000]


class PlagiarismService:
    @staticmethod
    def calculate_similarity(base_text: str, comparison_text: str) -> float:
        if not base_text.strip() or not comparison_text.strip():
            return 0.0
        matrix = TfidfVectorizer(stop_words='english').fit_transform([base_text, comparison_text])
        similarity = cosine_similarity(matrix[0:1], matrix[1:2])[0][0]
        return round(float(similarity) * 100, 2)

    @classmethod
    def run_for_submission(cls, submission: Submission) -> PlagiarismReport:
        sibling_submissions = Submission.objects.filter(assignment=submission.assignment).exclude(id=submission.id)
        best_score = 0.0
        matched_submission = None

        for sibling in sibling_submissions:
            score = cls.calculate_similarity(submission.extracted_text, sibling.extracted_text)
            if score > best_score:
                best_score = score
                matched_submission = sibling
        answer_key_score = cls.calculate_similarity(submission.extracted_text, submission.assignment.answer_key)
        submission.plagiarism_score = best_score
        submission.save(update_fields=['plagiarism_score', 'updated_at'])
        report, _ = PlagiarismReport.objects.update_or_create(
            submission=submission,
            defaults={
                'similarity_percentage': best_score,
                'matched_submission': matched_submission,
                'matched_answer_key_percentage': answer_key_score,
                'details': {
                    'matched_submission_id': str(matched_submission.id) if matched_submission else None,
                    'answer_key_similarity': answer_key_score,
                },
            },
        )
        return report


class AssignmentEvaluationService:
    def __init__(self) -> None:
        self.rag = PineconeRAGService()
        self.provider = 'none'
        self.llm = self._build_llm()

    def _build_llm(self):
        if settings.AI_PROVIDER == 'gemini' and settings.GEMINI_API_KEY:
            if ChatGoogleGenerativeAI is not None:
                self.provider = 'langchain_gemini'
                return ChatGoogleGenerativeAI(
                    model=settings.GEMINI_MODEL,
                    google_api_key=settings.GEMINI_API_KEY,
                    temperature=0,
                )
            if google_genai is not None:
                self.provider = 'google_genai'
                return google_genai.Client(api_key=settings.GEMINI_API_KEY)

        if settings.OPENAI_API_KEY:
            if ChatOpenAI is not None:
                self.provider = 'langchain_openai'
                return ChatOpenAI(api_key=settings.OPENAI_API_KEY, model=settings.OPENAI_MODEL, temperature=0)
            if OpenAI is not None:
                self.provider = 'openai_sdk'
                return OpenAI(api_key=settings.OPENAI_API_KEY)

        self.provider = 'none'
        return None

    @staticmethod
    def _tokenize(text: str) -> list[str]:
        return re.findall(r"[A-Za-z][A-Za-z0-9_+-]+", (text or '').lower())

    def _content_tokens(self, text: str) -> set[str]:
        return {token for token in self._tokenize(text) if token not in STOPWORDS and len(token) > 2}

    def _parse_rubric(self, rubric_text: str) -> dict[str, Any]:
        weights = DEFAULT_CRITERIA_WEIGHTS.copy()
        items: list[dict[str, Any]] = []

        for raw_line in (rubric_text or '').splitlines():
            line = raw_line.strip('•- ').strip()
            if not line:
                continue
            match = re.match(r'(?P<criterion>[A-Za-z_ ]+?)\s*[:\-]\s*(?P<weight>\d+(?:\.\d+)?)', line)
            if match:
                key = match.group('criterion').strip().lower().replace(' ', '_')
                weight = float(match.group('weight'))
                items.append({'criterion': key, 'label': match.group('criterion').strip(), 'weight': weight})
                if key in weights:
                    weights[key] = int(round(weight))
            else:
                items.append({'criterion': line.lower().replace(' ', '_'), 'label': line, 'weight': None})

        total = sum(weights.values()) or 1
        if total != 100:
            scale = 100 / total
            weights = {key: max(1, int(round(value * scale))) for key, value in weights.items()}
            diff = 100 - sum(weights.values())
            if diff:
                weights['correctness'] = max(1, weights['correctness'] + diff)

        return {
            'weights': weights,
            'items': items,
        }

    def _segment_answers_by_question(self, extracted_text: str, questions: list[AssignmentQuestion]) -> dict[int, str]:
        text = (extracted_text or '').strip()
        if not text:
            return {question.question_number: '' for question in questions}

        normalized = text.replace('\r', '')
        pattern = re.compile(r'(?im)^\s*(?:q(?:uestion)?\s*)?(\d{1,2})[\)\].:-]?\s+')
        matches = list(pattern.finditer(normalized))
        segments: dict[int, str] = {}

        if matches:
            for index, match in enumerate(matches):
                question_number = int(match.group(1))
                start = match.end()
                end = matches[index + 1].start() if index + 1 < len(matches) else len(normalized)
                segments[question_number] = normalized[start:end].strip()

        if not segments:
            paragraphs = [paragraph.strip() for paragraph in re.split(r'\n{2,}', normalized) if paragraph.strip()]
            if len(paragraphs) >= len(questions):
                for index, question in enumerate(questions):
                    segments[question.question_number] = paragraphs[index] if index < len(paragraphs) else ''
            else:
                for question in questions:
                    segments[question.question_number] = normalized

        return {question.question_number: segments.get(question.question_number, normalized) for question in questions}

    def _topic_coverage(self, reference_text: str, extracted_text: str, limit: int = 12) -> dict[str, Any]:
        reference_tokens = list(self._content_tokens(reference_text))
        student_tokens = self._content_tokens(extracted_text)
        token_frequency = Counter(reference_tokens)
        topics = [token for token, _ in token_frequency.most_common(limit)]
        covered_topics = [topic for topic in topics if topic in student_tokens]
        missing_topics = [topic for topic in topics if topic not in student_tokens]
        coverage_ratio = (len(covered_topics) / len(topics)) if topics else 0.0
        return {
            'topics': topics,
            'covered_topics': covered_topics,
            'missing_topics': missing_topics,
            'coverage_ratio': round(coverage_ratio, 4),
        }

    def _rubric_breakdown(self, rubric_items: list[dict[str, Any]], extracted_text: str) -> dict[str, Any]:
        student_tokens = self._content_tokens(extracted_text)
        item_results = []
        matched_count = 0

        for item in rubric_items[:8]:
            label = item.get('label') or item.get('criterion') or ''
            item_tokens = self._content_tokens(label)
            if not item_tokens:
                continue
            overlap = len(item_tokens & student_tokens)
            ratio = overlap / len(item_tokens)
            matched = ratio >= 0.35
            if matched:
                matched_count += 1
            item_results.append(
                {
                    'criterion': label,
                    'coverage_ratio': round(ratio, 4),
                    'matched': matched,
                }
            )

        alignment_ratio = (matched_count / len(item_results)) if item_results else 0.0
        return {
            'alignment_ratio': round(alignment_ratio, 4),
            'items': item_results,
        }

    def _grammar_analysis(self, text: str) -> dict[str, Any]:
        cleaned = (text or '').strip()
        words = cleaned.split()
        word_count = len(words)
        sentences = [segment.strip() for segment in re.split(r'[.!?]+', cleaned) if segment.strip()]
        sentence_count = len(sentences)
        avg_sentence_length = (word_count / sentence_count) if sentence_count else float(word_count)
        capitalization_bonus = 1 if cleaned and cleaned[0].isupper() else 0
        punctuation_bonus = 1 if re.search(r'[.!?]$', cleaned) else 0
        paragraph_bonus = 1 if '\n' in cleaned else 0
        long_sentence_penalty = 1 if avg_sentence_length > 35 else 0
        short_answer_penalty = 2 if word_count < 25 else 1 if word_count < 50 else 0
        repeated_words = sum(1 for index in range(1, len(words)) if words[index].lower() == words[index - 1].lower())
        repetition_penalty = 1 if repeated_words >= 2 else 0
        raw_score = 10 - long_sentence_penalty - short_answer_penalty - repetition_penalty + capitalization_bonus + punctuation_bonus + paragraph_bonus
        score = max(2, min(10, raw_score)) if cleaned else 0

        notes = []
        if short_answer_penalty:
            notes.append('The response is quite short, which limits grammar and clarity assessment.')
        if long_sentence_penalty:
            notes.append('Some sentences may be too long and could be clearer if split into smaller parts.')
        if repetition_penalty:
            notes.append('Repeated adjacent words were detected, suggesting proofreading issues.')
        if not notes and cleaned:
            notes.append('Sentence structure and punctuation appear reasonably clear.')

        return {
            'score': int(score),
            'word_count': word_count,
            'sentence_count': sentence_count,
            'avg_sentence_length': round(avg_sentence_length, 2) if sentence_count else 0,
            'notes': notes,
        }

    def _question_breakdown(self, submission: Submission, extracted_text: str) -> dict[str, Any]:
        questions = list(submission.assignment.questions.all())
        if not questions:
            return {'overall_ratio': 0.0, 'total_score': 0.0, 'total_marks': 0, 'items': [], 'segmented_answers': {}}

        segmented_answers = self._segment_answers_by_question(extracted_text, questions)
        full_text = extracted_text or ''
        breakdown = []
        total_score = 0.0
        total_marks = 0.0

        for question in questions:
            answer_segment = segmented_answers.get(question.question_number, full_text)
            reference_text = ' '.join(filter(None, [question.expected_answer, question.prompt])).strip()
            similarity = PlagiarismService.calculate_similarity(answer_segment, reference_text)
            reference_tokens = self._content_tokens(reference_text)
            answer_tokens = self._content_tokens(answer_segment)
            keyword_overlap = (len(reference_tokens & answer_tokens) / len(reference_tokens)) if reference_tokens else 0.0
            score_ratio = min(1.0, ((similarity / 100) * 0.6) + (keyword_overlap * 0.4))
            achieved_marks = round(question.marks * score_ratio, 2)
            total_score += achieved_marks
            total_marks += question.marks

            feedback = (
                'Strong coverage of the expected answer.' if score_ratio >= 0.75
                else 'Partial coverage of the expected answer; some details are still missing.' if score_ratio >= 0.45
                else 'Limited coverage of the expected answer; key concepts should be expanded.'
            )
            breakdown.append(
                {
                    'question_number': question.question_number,
                    'prompt': question.prompt,
                    'expected_answer': question.expected_answer,
                    'answer_segment': answer_segment[:1200],
                    'marks': question.marks,
                    'awarded_marks': achieved_marks,
                    'score_ratio': round(score_ratio, 4),
                    'similarity': similarity,
                    'keyword_overlap_ratio': round(keyword_overlap, 4),
                    'feedback': feedback,
                }
            )

        overall_ratio = (total_score / total_marks) if total_marks else 0.0
        return {
            'overall_ratio': round(overall_ratio, 4),
            'total_score': round(total_score, 2),
            'total_marks': round(total_marks, 2),
            'items': breakdown,
            'segmented_answers': {str(key): value[:1200] for key, value in segmented_answers.items()},
        }

    def _build_structured_prompt(self, submission: Submission, context: str, criteria_weights: dict[str, int]) -> str:
        question_lines = [
            f"Q{question.question_number} ({question.marks} marks): {question.prompt}\nExpected answer: {question.expected_answer}"
            for question in submission.assignment.questions.all()
        ]
        return f"""
You are evaluating an academic submission. Return only valid JSON.

JSON schema:
{{
  "score": number,
  "strengths": [string],
  "weaknesses": [string],
  "recommendations": [string],
  "criterion_scores": {{
    {', '.join(f'"{key}": number' for key in criteria_weights.keys())}
  }},
  "question_breakdown": [
    {{
      "question_number": number,
      "awarded_marks": number,
      "feedback": string
    }}
  ]
}}

Assignment title: {submission.assignment.title}
Assignment description: {submission.assignment.description}
Rubric: {submission.assignment.grading_rubric}
Answer key: {submission.assignment.answer_key}
Criteria weights: {json.dumps(criteria_weights)}
Questions:
{'\n\n'.join(question_lines) if question_lines else 'No individual questions provided.'}
Reference context:
{context}
Student answer:
{submission.extracted_text}
""".strip()

    def _parse_llm_json_response(self, raw_text: str, criteria_weights: dict[str, int]) -> dict[str, Any]:
        cleaned = (raw_text or '').strip()
        if not cleaned:
            raise ValueError('The AI provider returned an empty response.')

        try:
            payload = json.loads(cleaned)
        except json.JSONDecodeError:
            match = re.search(r'\{.*\}', cleaned, re.DOTALL)
            if not match:
                raise ValueError('The AI response did not contain valid JSON.')
            payload = json.loads(match.group(0))

        criterion_scores = payload.get('criterion_scores') or {}
        normalized_scores = {key: int(round(float(criterion_scores.get(key, 0)))) for key in criteria_weights.keys()}
        score = float(payload.get('score', sum(normalized_scores.values())))
        score = max(0.0, min(100.0, score))

        return {
            'score': round(score, 2),
            'strengths': [str(item) for item in payload.get('strengths', [])][:5],
            'weaknesses': [str(item) for item in payload.get('weaknesses', [])][:5],
            'recommendations': [str(item) for item in payload.get('recommendations', [])][:6],
            'criterion_scores': normalized_scores,
            'llm_question_breakdown': payload.get('question_breakdown', []),
            'raw_response': {'content': cleaned},
        }

    def _heuristic_evaluate(self, submission: Submission, context: str, reason: str | None = None) -> dict[str, Any]:
        extracted_text = (submission.extracted_text or '').strip()
        rubric_data = self._parse_rubric(submission.assignment.grading_rubric)
        criteria_weights = rubric_data['weights']

        if not extracted_text:
            return {
                'score': 0,
                'strengths': [],
                'weaknesses': ['No text could be extracted from the uploaded file.'],
                'recommendations': ['Upload a clearer PDF, DOCX, or image so OCR can read the submission.'],
                'criterion_scores': {key: 0 for key in criteria_weights},
                'raw_response': {'fallback_mode': 'heuristic', 'reason': reason or 'empty_extracted_text'},
                'log_status': 'failed',
                'log_error_message': reason or 'No extracted text was available for evaluation.',
                'log_provider': 'heuristic',
                'log_model_name': 'heuristic-fallback',
            }

        reference_text = ' '.join(
            filter(
                None,
                [submission.assignment.answer_key, submission.assignment.grading_rubric, context],
            )
        ).strip() or submission.assignment.description or submission.assignment.title or ''

        similarity = PlagiarismService.calculate_similarity(extracted_text, reference_text)
        reference_tokens = self._content_tokens(reference_text)
        student_tokens = self._content_tokens(extracted_text)
        keyword_overlap_ratio = (len(student_tokens & reference_tokens) / len(reference_tokens)) if reference_tokens else 0.0
        answer_word_count = len(extracted_text.split())
        reference_word_count = max(len(reference_text.split()), 1)
        completeness_ratio = min(answer_word_count / max(reference_word_count * 0.6, 1), 1.0)
        has_examples = any(marker in extracted_text.lower() for marker in ['for example', 'e.g.', 'such as', 'for instance'])
        example_ratio = 1.0 if has_examples else 0.6 if answer_word_count >= 80 else 0.3

        topic_data = self._topic_coverage(reference_text, extracted_text)
        rubric_breakdown = self._rubric_breakdown(rubric_data['items'], extracted_text)
        grammar_data = self._grammar_analysis(extracted_text)
        question_data = self._question_breakdown(submission, extracted_text)
        question_ratio = question_data['overall_ratio'] if question_data['total_marks'] else min(1.0, ((similarity / 100) * 0.6) + (keyword_overlap_ratio * 0.4))

        criterion_scores = {
            'correctness': round(criteria_weights['correctness'] * min(1.0, ((similarity / 100) * 0.5) + (question_ratio * 0.5))),
            'completeness': round(criteria_weights['completeness'] * max(question_ratio, completeness_ratio)),
            'concept_understanding': round(criteria_weights['concept_understanding'] * min(1.0, keyword_overlap_ratio * 1.5)),
            'technical_accuracy': round(criteria_weights['technical_accuracy'] * min(1.0, ((similarity / 100) * 0.5) + (keyword_overlap_ratio * 0.25) + (question_ratio * 0.25))),
            'grammar': round(criteria_weights['grammar'] * (grammar_data['score'] / 10)),
            'examples': round(criteria_weights['examples'] * example_ratio),
            'rubric_alignment': round(criteria_weights['rubric_alignment'] * rubric_breakdown['alignment_ratio']),
            'topic_coverage': round(criteria_weights['topic_coverage'] * topic_data['coverage_ratio']),
        }
        total_score = max(0, min(100, sum(criterion_scores.values())))

        strengths: list[str] = []
        weaknesses: list[str] = []
        recommendations: list[str] = []

        if question_ratio >= 0.7:
            strengths.append('Your answer performs well across the assignment questions and covers most expected points.')
        elif question_ratio >= 0.45:
            strengths.append('Your answer partially addresses the assignment questions and shows developing understanding.')
        else:
            weaknesses.append('Several assignment questions are only partially answered or missing important concepts.')
            recommendations.append('Review each question one by one and ensure every required part is answered explicitly.')

        if rubric_breakdown['alignment_ratio'] >= 0.6:
            strengths.append('Your response aligns well with the grading rubric and expected evaluation criteria.')
        else:
            weaknesses.append('Your response does not align strongly with the grading rubric criteria.')
            recommendations.append('Use the rubric headings and required criteria more directly in your answer structure.')

        if topic_data['coverage_ratio'] >= 0.6:
            strengths.append('You covered many of the important topics and keywords expected in this assignment.')
        else:
            weaknesses.append('Important topics are still missing from your response.')
            if topic_data['missing_topics']:
                recommendations.append(f"Revise and include these missing topics where relevant: {', '.join(topic_data['missing_topics'][:6])}.")
            else:
                recommendations.append('Add more of the expected terminology and concepts from the reference material.')

        if grammar_data['score'] >= 8:
            strengths.append('Your writing is reasonably clear and grammatically consistent.')
        elif grammar_data['score'] <= 5:
            weaknesses.append('Writing clarity and grammar reduce the overall quality of the answer.')
            recommendations.append('Proofread the answer for sentence clarity, punctuation, and repeated wording before submission.')

        if not has_examples:
            weaknesses.append('The answer would be stronger with concrete examples or practical illustrations.')
            recommendations.append('Include at least one example, case, or application to demonstrate understanding.')
        else:
            strengths.append('Examples or illustrations were used to support the explanation.')

        if reason:
            recommendations.append('External AI review was unavailable, so a rubric-aware fallback evaluator generated this score.')

        strengths = strengths[:4] or ['Your submission was processed successfully using rubric-aware heuristic evaluation.']
        weaknesses = weaknesses[:4] or ['No major weaknesses were detected by the fallback evaluator.']
        recommendations = recommendations[:5] or ['Continue refining clarity, structure, and completeness in future submissions.']

        return {
            'score': round(total_score, 2),
            'strengths': strengths,
            'weaknesses': weaknesses,
            'recommendations': recommendations,
            'criterion_scores': criterion_scores,
            'question_breakdown': question_data,
            'raw_response': {
                'fallback_mode': 'heuristic',
                'reason': reason,
                'similarity': similarity,
                'keyword_overlap_ratio': round(keyword_overlap_ratio, 4),
                'answer_word_count': answer_word_count,
                'question_breakdown': question_data,
                'rubric_breakdown': rubric_breakdown,
                'topic_coverage': topic_data,
                'grammar_analysis': grammar_data,
                'rag_context_excerpt': context[:2000],
                'rubric_parser': rubric_data,
            },
            'log_status': 'failed' if reason else 'success',
            'log_error_message': reason or '',
            'log_provider': 'heuristic',
            'log_model_name': 'heuristic-fallback',
        }

    def _invoke_llm(self, prompt: str) -> str:
        if self.provider in {'langchain_openai', 'langchain_gemini'} and self.llm is not None:
            response = self.llm.invoke(prompt)
            return getattr(response, 'content', '') or ''

        if self.provider == 'openai_sdk' and self.llm is not None:
            response = self.llm.chat.completions.create(
                model=settings.OPENAI_MODEL,
                temperature=0,
                messages=[
                    {'role': 'system', 'content': 'You are an academic evaluator that responds using strict JSON only.'},
                    {'role': 'user', 'content': prompt},
                ],
            )
            return response.choices[0].message.content or ''

        if self.provider == 'google_genai' and self.llm is not None:
            response = self.llm.models.generate_content(model=settings.GEMINI_MODEL, contents=prompt)
            return getattr(response, 'text', '') or ''

        return ''

    @transaction.atomic
    def evaluate(self, submission: Submission) -> EvaluationResult:
        context = self.rag.retrieve_context(submission)
        parsed = self._heuristic_evaluate(submission, context)
        log_defaults = {
            'provider': parsed.get('log_provider', 'heuristic'),
            'model_name': parsed.get('log_model_name', 'heuristic-fallback'),
            'status': parsed.get('log_status', 'success'),
            'error_message': parsed.get('log_error_message', ''),
        }

        if self.llm and (submission.extracted_text or '').strip():
            criteria_weights = self._parse_rubric(submission.assignment.grading_rubric)['weights']
            prompt = self._build_structured_prompt(submission, context, criteria_weights)
            try:
                raw_text = self._invoke_llm(prompt)
                llm_parsed = self._parse_llm_json_response(raw_text, criteria_weights)
                parsed['score'] = llm_parsed['score']
                parsed['strengths'] = llm_parsed['strengths'] or parsed['strengths']
                parsed['weaknesses'] = llm_parsed['weaknesses'] or parsed['weaknesses']
                parsed['recommendations'] = llm_parsed['recommendations'] or parsed['recommendations']
                parsed['criterion_scores'] = llm_parsed['criterion_scores'] or parsed['criterion_scores']
                parsed['raw_response']['llm_json'] = llm_parsed['raw_response']['content']
                parsed['raw_response']['llm_provider'] = self.provider
                if llm_parsed.get('llm_question_breakdown'):
                    parsed['raw_response']['llm_question_breakdown'] = llm_parsed['llm_question_breakdown']
                parsed['strengths'] = ['External AI review successfully enriched the rubric-aware evaluation.', *parsed['strengths']][:5]
                log_defaults.update(
                    {
                        'provider': settings.AI_PROVIDER,
                        'model_name': settings.GEMINI_MODEL if settings.AI_PROVIDER == 'gemini' else settings.OPENAI_MODEL,
                        'status': 'success',
                        'error_message': '',
                    }
                )
            except Exception as exc:
                logger.exception('AI evaluation failed for submission %s', submission.id)
                parsed = self._heuristic_evaluate(submission, context, reason=str(exc))
                log_defaults.update(
                    {
                        'provider': settings.AI_PROVIDER,
                        'model_name': settings.GEMINI_MODEL if settings.AI_PROVIDER == 'gemini' else settings.OPENAI_MODEL,
                        'status': 'failed',
                        'error_message': str(exc),
                    }
                )

        result, _ = EvaluationResult.objects.update_or_create(
            submission=submission,
            defaults={
                'score': parsed['score'],
                'strengths': parsed['strengths'],
                'weaknesses': parsed['weaknesses'],
                'recommendations': parsed['recommendations'],
                'criterion_scores': parsed['criterion_scores'],
                'raw_response': parsed['raw_response'],
            },
        )

        submission.ai_score = parsed['score']
        submission.feedback = {
            'strengths': parsed['strengths'],
            'weaknesses': parsed['weaknesses'],
            'recommendations': parsed['recommendations'],
            'question_breakdown': parsed.get('question_breakdown', {}),
        }
        submission.status = 'evaluated'
        submission.save(update_fields=['ai_score', 'feedback', 'status', 'updated_at'])

        AIRequestLog.objects.create(
            school=submission.assignment.school,
            assignment=submission.assignment,
            submission=submission,
            provider=log_defaults['provider'],
            model_name=log_defaults['model_name'],
            status=log_defaults['status'],
            error_message=log_defaults['error_message'],
        )
        return result
