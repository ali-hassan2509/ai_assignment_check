from __future__ import annotations

from django.contrib.auth import authenticate, get_user_model
from django.utils import timezone
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from .models import EmailVerificationToken, PasswordResetToken, UserRole
from .services import UserService

User = get_user_model()


class UserSerializer(serializers.ModelSerializer):
    school_name = serializers.CharField(source='school.name', read_only=True)

    class Meta:
        model = User
        fields = [
            'id',
            'first_name',
            'last_name',
            'email',
            'phone',
            'profile_picture',
            'role',
            'school',
            'school_name',
            'is_active',
            'is_email_verified',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['is_email_verified', 'created_at', 'updated_at']


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=8)

    class Meta:
        model = User
        fields = [
            'first_name',
            'last_name',
            'email',
            'phone',
            'role',
            'school',
            'password',
        ]

    def validate(self, attrs):
        request = self.context['request']
        role = attrs.get('role', UserRole.STUDENT)
        if request.user.role not in {UserRole.SUPER_ADMIN, UserRole.SCHOOL_ADMIN}:
            raise serializers.ValidationError('You do not have permission to create users.')
        if request.user.role == UserRole.SCHOOL_ADMIN:
            attrs['school'] = request.user.school
            if role == UserRole.SUPER_ADMIN:
                raise serializers.ValidationError('School admins cannot create super admins.')
        return attrs

    def create(self, validated_data):
        return UserService.create_user(**validated_data)


class LoginSerializer(TokenObtainPairSerializer):
    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        token['email'] = user.email
        token['role'] = user.role
        token['school_id'] = str(user.school_id) if user.school_id else None
        return token

    def validate(self, attrs):
        data = super().validate(attrs)
        data['user'] = UserSerializer(self.user).data
        return data


class ChangePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, min_length=8)

    def validate_old_password(self, value):
        user = self.context['request'].user
        if not user.check_password(value):
            raise serializers.ValidationError('Old password is incorrect.')
        return value


class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()


class PasswordResetConfirmSerializer(serializers.Serializer):
    token = serializers.UUIDField()
    new_password = serializers.CharField(write_only=True, min_length=8)

    def save(self, **kwargs):
        token = PasswordResetToken.objects.select_related('user').get(token=self.validated_data['token'])
        if not token.is_valid:
            raise serializers.ValidationError('This reset token is invalid or expired.')
        token.user.set_password(self.validated_data['new_password'])
        token.user.save(update_fields=['password'])
        token.used_at = timezone.now()
        token.save(update_fields=['used_at'])
        return token.user


class EmailVerificationSerializer(serializers.Serializer):
    token = serializers.UUIDField()

    def save(self, **kwargs):
        token = EmailVerificationToken.objects.select_related('user').get(token=self.validated_data['token'])
        if not token.is_valid:
            raise serializers.ValidationError('Verification token is invalid or expired.')
        return UserService.mark_email_verified(token)
