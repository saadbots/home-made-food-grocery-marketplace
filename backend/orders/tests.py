from datetime import timedelta
from io import StringIO
from unittest.mock import patch

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import RequestFactory, TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken

from .models import AccountProfile, ChefProfile, CustomerProfile, CustomRequest, InventoryItem, MenuItem, Order
from .admin import ChefProfileAdmin


User = get_user_model()
STRONG_PASSWORD = "Fresh-Market-Account-2026!"


class AccountApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()

    def register_customer(self, email="customer@example.test"):
        return self.client.post("/api/auth/register/customer/", {
            "name": "Test Customer", "email": email, "password": STRONG_PASSWORD,
        }, format="json")

    def register_chef(self, email="chef@example.test"):
        return self.client.post("/api/auth/register/chef/", {
            "name": "Test Chef", "email": email, "password": STRONG_PASSWORD,
        }, format="json")

    def test_customer_register_and_login(self):
        weak = self.client.post("/api/auth/register/customer/", {
            "name": "Test Customer", "email": "customer@example.test", "password": "customer@example.test",
        }, format="json")
        self.assertEqual(weak.status_code, 400)
        response = self.register_customer()
        self.assertEqual(response.status_code, 201)
        user = User.objects.get(email="customer@example.test")
        self.assertTrue(user.check_password(STRONG_PASSWORD))
        self.assertEqual(user.account_profile.role, AccountProfile.Role.CUSTOMER)
        self.assertTrue(CustomerProfile.objects.filter(account=user.account_profile).exists())
        self.assertIn("access", response.data)
        self.assertIn("home_food_refresh", response.cookies)

        login = self.client.post("/api/auth/login/", {
            "email": "CUSTOMER@example.test", "password": STRONG_PASSWORD,
        }, format="json")
        self.assertEqual(login.status_code, 200)
        self.assertEqual(login.data["user"]["role"], "customer")

    def test_chef_registration_pending_and_admin_approval(self):
        response = self.register_chef()
        self.assertEqual(response.status_code, 201)
        user = User.objects.get(email="chef@example.test")
        chef = user.account_profile.chef
        self.assertEqual(chef.approval_status, ChefProfile.ApprovalStatus.PENDING)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
        self.assertEqual(self.client.get("/api/chef/foods/").status_code, 403)

        staff = User.objects.create_superuser(username="approver", email="approver@example.test", password=STRONG_PASSWORD)
        chef.approval_status = ChefProfile.ApprovalStatus.APPROVED
        request = RequestFactory().post("/admin/orders/chefprofile/")
        request.user = staff
        ChefProfileAdmin(ChefProfile, admin.site).save_model(request, chef, form=None, change=True)
        chef.refresh_from_db()
        self.assertEqual(chef.approved_by, staff)
        self.assertIsNotNone(chef.approved_at)
        self.assertEqual(self.client.get("/api/chef/foods/").status_code, 200)
        login = self.client.post("/api/auth/login/", {
            "email": "chef@example.test", "password": STRONG_PASSWORD,
        }, format="json")
        self.assertEqual(login.status_code, 200)
        self.assertEqual(login.data["user"]["approval_status"], "approved")

    def test_customer_is_denied_chef_endpoints(self):
        response = self.register_customer()
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
        self.assertEqual(self.client.get("/api/chef/orders/").status_code, 403)
        self.assertEqual(self.client.get("/api/chef/foods/").status_code, 403)

    def test_existing_chef_order_status_endpoint_still_works(self):
        response = self.register_chef()
        user = User.objects.get(email="chef@example.test")
        chef = user.account_profile.chef
        chef.approval_status = ChefProfile.ApprovalStatus.APPROVED
        chef.save()
        order = Order.objects.create(
            order_number="TEST-100", customer_name="Customer", food_name="Meal",
            quantity=1, pickup_time=timezone.now(), total_amount="10.00", chef=chef,
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
        updated = self.client.patch(f"/api/chef/orders/{order.pk}/status/", {"status": "Accepted"}, format="json")
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.data["status"], Order.Status.ACCEPTED)

    def test_chef_data_is_scoped_and_server_assigns_owner(self):
        chef_response = self.register_chef()
        chef_user = User.objects.get(email="chef@example.test")
        chef_user.account_profile.chef.approval_status = ChefProfile.ApprovalStatus.APPROVED
        chef_user.account_profile.chef.save()
        other_response = self.register_chef("other@example.test")
        other_user = User.objects.get(email="other@example.test")
        other_user.account_profile.chef.approval_status = ChefProfile.ApprovalStatus.APPROVED
        other_user.account_profile.chef.save()
        owned = MenuItem.objects.create(name="Owned", category="Meal", price="8.00", chef=chef_user.account_profile.chef)
        private = MenuItem.objects.create(name="Private", category="Meal", price="9.00", chef=other_user.account_profile.chef)

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {chef_response.data['access']}")
        response = self.client.get("/api/chef/foods/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual([item["id"] for item in response.data], [owned.id])
        self.assertEqual(self.client.get(f"/api/chef/foods/{private.id}/").status_code, 404)

        created = self.client.post("/api/chef/foods/", {
            "name": "Created", "category": "Meal", "price": "5.50", "chef": other_user.account_profile.chef.pk,
        }, format="json")
        self.assertEqual(created.status_code, 201)
        self.assertEqual(MenuItem.objects.get(pk=created.data["id"]).chef_id, chef_user.account_profile.chef.pk)

    def test_logout_blacklists_refresh_and_expired_access_is_rejected(self):
        response = self.register_customer()
        raw_refresh = response.cookies["home_food_refresh"].value
        logout = self.client.post("/api/auth/logout/")
        self.assertEqual(logout.status_code, 204)
        self.client.cookies["home_food_refresh"] = raw_refresh
        self.assertEqual(self.client.post("/api/auth/refresh/").status_code, 401)

        expired = AccessToken.for_user(User.objects.get(email="customer@example.test"))
        expired.set_exp(lifetime=timedelta(seconds=-5))
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {expired}")
        self.assertEqual(self.client.get("/api/auth/me/").status_code, 401)


@override_settings(DEBUG=True)
class DemoAccountCommandTests(TestCase):
    @patch.dict("os.environ", {"ENVIRONMENT": "development", "DEMO_LOGIN_ENABLED": "true"})
    def test_demo_command_is_repeatable_and_does_not_reset_passwords(self):
        call_command("ensure_demo_accounts", stdout=StringIO())
        customer = User.objects.get(username="demo.customer@example.test")
        chef = User.objects.get(username="demo.chef@example.test")
        original_hash = customer.password
        original_count = User.objects.count()
        self.assertEqual(chef.account_profile.chef.approval_status, ChefProfile.ApprovalStatus.APPROVED)
        self.assertTrue(customer.password.startswith("pbkdf2_sha256$"))

        customer.email = "customer-info-preserved@example.test"
        customer.first_name = "Customer Name Preserved"
        customer.save(update_fields=["email", "first_name"])
        chef.email = "chef-info-preserved@example.test"
        chef.first_name = "Chef Name Preserved"
        chef.save(update_fields=["email", "first_name"])
        chef.account_profile.chef.approval_status = ChefProfile.ApprovalStatus.SUSPENDED
        chef.account_profile.chef.save(update_fields=["approval_status"])

        # Existing historical rows must remain unassigned; demo seeding has no claim-all behavior.
        Order.objects.create(order_number="DEMO-OLD-1", customer_name="Legacy", food_name="Meal", pickup_time=timezone.now(), total_amount="1.00")
        MenuItem.objects.create(name="Legacy dish", category="Meal", price="1.00")
        InventoryItem.objects.create(name="Legacy stock")
        CustomRequest.objects.create(customer="Legacy", details="Legacy request")
        call_command("ensure_demo_accounts", stdout=StringIO())
        customer.refresh_from_db()
        chef.refresh_from_db()
        chef.account_profile.chef.refresh_from_db()
        self.assertEqual(customer.password, original_hash)
        self.assertEqual(User.objects.count(), original_count)
        self.assertEqual((customer.email, customer.first_name), ("customer-info-preserved@example.test", "Customer Name Preserved"))
        self.assertEqual((chef.email, chef.first_name), ("chef-info-preserved@example.test", "Chef Name Preserved"))
        self.assertEqual(chef.account_profile.chef.approval_status, ChefProfile.ApprovalStatus.SUSPENDED)
        self.assertIsNone(Order.objects.get(order_number="DEMO-OLD-1").chef_id)
        self.assertIsNone(MenuItem.objects.get(name="Legacy dish").chef_id)
        self.assertIsNone(InventoryItem.objects.get(name="Legacy stock").chef_id)
        self.assertIsNone(CustomRequest.objects.get(customer="Legacy").chef_id)
