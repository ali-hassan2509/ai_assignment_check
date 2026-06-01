from __future__ import annotations

import os
import uuid
from pathlib import Path
from django.conf import settings
from django.core.exceptions import ValidationError

ALLOWED_EXTENSIONS = {'.pdf', '.docx', '.png', '.jpg', '.jpeg'}


def validate_upload_file(file_obj) -> None:
    suffix = Path(file_obj.name).suffix.lower()
    if suffix not in ALLOWED_EXTENSIONS:
        raise ValidationError(f'Unsupported file type: {suffix}')
    max_size = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    if file_obj.size > max_size:
        raise ValidationError(f'File exceeds {settings.MAX_UPLOAD_SIZE_MB} MB limit.')


def _short_uuid(value) -> str:
    return str(value).replace('-', '')[:8] if value else 'new'


def _safe_extension(filename: str) -> str:
    suffix = Path(filename).suffix.lower()
    return suffix if suffix in ALLOWED_EXTENSIONS else '.bin'


def _random_filename(filename: str) -> str:
    return f"{uuid.uuid4().hex[:16]}{_safe_extension(filename)}"


def assignment_reference_upload_path(instance, filename: str) -> str:
    return os.path.join(
        'references',
        _short_uuid(instance.assignment.school_id),
        _short_uuid(instance.assignment_id),
        _random_filename(filename),
    )


def submission_upload_path(instance, filename: str) -> str:
    return os.path.join(
        'submissions',
        _short_uuid(instance.assignment.school_id),
        _short_uuid(instance.assignment_id),
        _short_uuid(instance.student_id),
        _random_filename(filename),
    )


def profile_picture_upload_path(instance, filename: str) -> str:
    school_id = _short_uuid(instance.school_id) if instance.school_id else 'global'
    return os.path.join('profiles', school_id, _random_filename(filename))


def school_logo_upload_path(instance, filename: str) -> str:
    return os.path.join('schools', _short_uuid(instance.id), _random_filename(filename))
