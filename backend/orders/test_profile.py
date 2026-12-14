from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from .models import AccountProfile, ChefProfile, CustomerProfile


class CustomerProfileApiTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.customer = User.objects.create_user(
            username="profile-customer", email="profile-customer@example.test",
            first_name="Profile Customer", password="profile-safe-2026",
        )
        customer_account = AccountProfile.objects.create(user=cls.customer, role=AccountProfile.Role.CUSTOMER)
        cls.profile = CustomerProfile.objects.create(account=customer_account, phone="01700000000")

        cls.other_customer = User.objects.create_user(
            username="profile-customer-other", email="profile-other@example.test",
            first_name="Other Customer", password="profile-safe-2026",
        )
        other_account = AccountProfile.objects.create(user=cls.other_customer, role=AccountProfile.Role.CUSTOMER)
        cls.other_profile = CustomerProfile.objects.create(account=other_account, phone="01800000000")

        cls.chef = User.objects.create_user(
            username="profile-chef", email="profile-chef@example.test",
            password="profile-safe-2026",
        )
        chef_account = AccountProfile.objects.create(user=cls.chef, role=AccountProfile.Role.CHEF)
        ChefProfile.objects.create(account=chef_account, approval_status=ChefProfile.ApprovalStatus.APPROVED)

    def setUp(self):
        self.client = APIClient()

    def test_customer_reads_and_updates_only_their_profile(self):
        self.client.force_authenticate(self.customer)
        response = self.client.get("/api/customer/profile/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["name"], "Profile Customer")
        self.assertEqual(response.data["email"], "profile-customer@example.test")

        updated = self.client.patch("/api/customer/profile/", {
            "phone": "01712345678",
            "dietary_preferences": "Vegetarian, mild spice",
            "dietary_restrictions": "Avoid shellfish",
            "allergies": "Peanuts",
            "email": "changed@example.test",
            "role": "chef",
        }, format="json")
        self.assertEqual(updated.status_code, 200, updated.data)
        self.profile.refresh_from_db()
        self.customer.refresh_from_db()
        self.assertEqual(self.profile.phone, "01712345678")
        self.assertEqual(self.profile.dietary_preferences, "Vegetarian, mild spice")
        self.assertEqual(self.profile.dietary_restrictions, "Avoid shellfish")
        self.assertEqual(self.profile.allergies, "Peanuts")
        self.assertEqual(self.customer.email, "profile-customer@example.test")
        self.assertEqual(self.customer.account_profile.role, AccountProfile.Role.CUSTOMER)

        self.client.force_authenticate(self.other_customer)
        other_data = self.client.get("/api/customer/profile/").data
        self.assertEqual(other_data["id"], self.other_profile.pk)
        self.assertEqual(other_data["allergies"], "")

    def test_profile_requires_customer_role_and_validates_field_lengths(self):
        self.client.force_authenticate(self.customer)
        self.assertEqual(self.client.patch("/api/customer/profile/", {"allergies": "x" * 2001}, format="json").status_code, 400)
        self.assertEqual(self.client.patch("/api/customer/profile/", {"phone": "x" * 31}, format="json").status_code, 400)

        self.client.force_authenticate(self.chef)
        self.assertEqual(self.client.get("/api/customer/profile/").status_code, 403)
        self.assertEqual(self.client.patch("/api/customer/profile/", {"allergies": "Not allowed"}, format="json").status_code, 403)

        self.client.force_authenticate(None)
        self.assertEqual(self.client.get("/api/customer/profile/").status_code, 401)
