from django.contrib.auth import get_user_model
from django.test import TestCase


class UserModelTests(TestCase):
    def test_create_superuser_sets_role(self):
        user = get_user_model().objects.create_superuser(
            email='admin@example.com',
            password='StrongPass123!',
            first_name='Admin',
            last_name='User',
        )
        self.assertEqual(user.role, 'super_admin')
        self.assertTrue(user.is_superuser)
