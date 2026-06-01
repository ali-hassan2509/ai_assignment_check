from __future__ import annotations

import logging
from django.conf import settings
from django.contrib.auth import get_user_model
from django.utils import timezone
from notifications.tasks import send_templated_email_task
from .models import EmailVerificationToken, PasswordResetToken

logger = logging.getLogger(__name__)
User = get_user_model()


class UserService:
    @staticmethod
    def create_user(**validated_data):
        password = validated_data.pop('password')
        user = User.objects.create_user(password=password, **validated_data)
        verification = EmailVerificationToken.objects.create(user=user)
        verification_url = f"{settings.FRONTEND_URL}/verify-email?token={verification.token}"
        send_templated_email_task.delay(
            subject='Verify your email',
            recipient_list=[user.email],
            message=f'Welcome to AI Assignment Checker. Verify your email: {verification_url}',
        )
        logger.info('Created user %s', user.email)
        return user

    @staticmethod
    def request_password_reset(user):
        token = PasswordResetToken.objects.create(user=user)
        reset_url = f"{settings.FRONTEND_URL}/reset-password?token={token.token}"
        send_templated_email_task.delay(
            subject='Password reset request',
            recipient_list=[user.email],
            message=f'Reset your password using this link: {reset_url}',
        )
        return token

    @staticmethod
    def mark_email_verified(token: EmailVerificationToken):
        token.used_at = timezone.now()
        token.save(update_fields=['used_at'])
        user = token.user
        user.is_email_verified = True
        user.save(update_fields=['is_email_verified'])
        return user
