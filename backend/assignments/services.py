from __future__ import annotations

import logging
from .models import Assignment

logger = logging.getLogger(__name__)


class AssignmentService:
    @staticmethod
    def publish_assignment(assignment: Assignment) -> Assignment:
        assignment.status = 'published'
        assignment.save(update_fields=['status', 'updated_at'])
        logger.info('Published assignment %s', assignment.id)
        return assignment
