from datetime import date, timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from .models import AccountProfile, ChefProfile, CustomRequest, CustomerProfile


class CustomFoodRequestApiTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()

        def customer(username, name):
            user = User.objects.create_user(username=username, first_name=name, password="safe-pass-2026")
            account = AccountProfile.objects.create(user=user, role=AccountProfile.Role.CUSTOMER)
            profile = CustomerProfile.objects.create(account=account)
            return user, profile

        def chef(username, approval=ChefProfile.ApprovalStatus.APPROVED):
            user = User.objects.create_user(username=username, first_name=username.title(), password="safe-pass-2026")
            account = AccountProfile.objects.create(user=user, role=AccountProfile.Role.CHEF)
            return user, ChefProfile.objects.create(account=account, approval_status=approval)

        cls.customer_user, cls.customer_profile = customer("custom-customer", "Custom Customer")
        cls.other_customer_user, cls.other_customer_profile = customer("custom-customer-other", "Other Customer")
        cls.chef_user, cls.chef = chef("custom-chef")
        cls.other_chef_user, cls.other_chef = chef("custom-chef-other")
        cls.pending_chef_user, cls.pending_chef = chef("custom-chef-pending", ChefProfile.ApprovalStatus.PENDING)

    def setUp(self):
        self.client = APIClient()

    def customer_payload(self, **overrides):
        payload = {
            "chef_id": self.chef.pk,
            "food_name": "Vegetable biryani",
            "details": "Mild, with brown rice and fresh vegetables.",
            "portions": 4,
            "preferences": "No peanuts",
            "instructions": "Pack sauce separately",
            "date": (date.today() + timedelta(days=3)).isoformat(),
        }
        payload.update(overrides)
        return payload

    def create_request(self, **overrides):
        self.client.force_authenticate(self.customer_user)
        return self.client.post("/api/customer/custom-requests/", self.customer_payload(**overrides), format="json")

    def test_customer_creates_scoped_request_and_only_sees_their_own(self):
        created = self.create_request(status="Completed", customer="Someone else", quote="0.01")
        self.assertEqual(created.status_code, 201, created.data)
        row = CustomRequest.objects.get(pk=created.data["id"])
        self.assertEqual(row.customer_profile, self.customer_profile)
        self.assertEqual(row.customer, "Custom Customer")
        self.assertEqual(row.chef, self.chef)
        self.assertEqual(row.status, CustomRequest.Status.NEW)
        self.assertIsNone(row.quote)
        self.assertEqual(row.food_name, "Vegetable biryani")
        self.assertEqual(row.portions, 4)

        other = CustomRequest.objects.create(customer="Other Customer", customer_profile=self.other_customer_profile,
            chef=self.chef, food_name="Other meal", details="Private request")
        self.assertEqual(self.client.get("/api/customer/custom-requests/").data[0]["id"], row.pk)
        self.assertEqual(self.client.get(f"/api/customer/custom-requests/{other.pk}/").status_code, 404)

        self.client.force_authenticate(self.other_customer_user)
        self.assertEqual(self.client.get("/api/customer/custom-requests/").data[0]["id"], other.pk)
        self.assertEqual(self.client.get(f"/api/customer/custom-requests/{row.pk}/").status_code, 404)

    def test_customer_payload_validation_and_approved_chef_requirement(self):
        self.assertEqual(self.create_request(chef_id=self.pending_chef.pk).status_code, 400)
        self.assertEqual(self.create_request(food_name="  ").status_code, 400)
        self.assertEqual(self.create_request(details=" ").status_code, 400)
        self.assertEqual(self.create_request(portions=0).status_code, 400)
        self.assertEqual(self.create_request(portions=1001).status_code, 400)
        self.assertEqual(self.create_request(date=(date.today() - timedelta(days=1)).isoformat()).status_code, 400)
        self.assertEqual(self.create_request(details="x" * 5001).status_code, 400)
        self.assertEqual(CustomRequest.objects.count(), 0)

    def test_chef_scope_permissions_and_unsupported_mutations(self):
        own = self.create_request().data
        other = self.create_request(chef_id=self.other_chef.pk).data

        self.client.force_authenticate(self.chef_user)
        self.assertEqual(self.client.get("/api/chef/custom-requests/").data[0]["id"], own["id"])
        self.assertEqual(self.client.get(f"/api/chef/custom-requests/{other['id']}/").status_code, 404)
        self.assertEqual(self.client.patch(f"/api/chef/custom-requests/{other['id']}/", {"status": "Accepted", "quote": "12", "preparation_details": "Ready"}, format="json").status_code, 404)
        self.assertEqual(self.client.post("/api/chef/custom-requests/", {}, format="json").status_code, 405)
        self.assertEqual(self.client.delete(f"/api/chef/custom-requests/{own['id']}/").status_code, 405)

        self.client.force_authenticate(self.customer_user)
        self.assertEqual(self.client.get("/api/chef/custom-requests/").status_code, 403)
        self.assertEqual(self.client.patch(f"/api/customer/custom-requests/{own['id']}/", {"status": "Completed"}, format="json").status_code, 405)

        self.client.force_authenticate(self.pending_chef_user)
        self.assertEqual(self.client.get("/api/chef/custom-requests/").status_code, 403)

    def test_accept_requires_positive_price_and_preparation_then_progresses(self):
        created = self.create_request()
        request_id = created.data["id"]
        self.client.force_authenticate(self.chef_user)
        endpoint = f"/api/chef/custom-requests/{request_id}/"

        self.assertEqual(self.client.patch(endpoint, {"status": "Accepted"}, format="json").status_code, 400)
        self.assertEqual(self.client.patch(endpoint, {"status": "Accepted", "quote": "0", "preparation_details": "Kitchen prep"}, format="json").status_code, 400)
        self.assertEqual(self.client.patch(endpoint, {"status": "Accepted", "quote": "125.50", "preparation_details": "Cook fresh and pack hot."}, format="json").status_code, 200)

        for next_status in (CustomRequest.Status.PREPARING, CustomRequest.Status.READY, CustomRequest.Status.COMPLETED):
            response = self.client.patch(endpoint, {"status": next_status}, format="json")
            self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(self.client.patch(endpoint, {"status": "Completed"}, format="json").status_code, 400)

        self.client.force_authenticate(self.customer_user)
        detail = self.client.get(f"/api/customer/custom-requests/{request_id}/").data
        self.assertEqual(detail["status"], CustomRequest.Status.COMPLETED)
        self.assertEqual(detail["quote"], "125.50")
        self.assertEqual(detail["preparation_details"], "Cook fresh and pack hot.")

    def test_decline_requires_reason_and_customer_can_see_response(self):
        request_id = self.create_request().data["id"]
        self.client.force_authenticate(self.chef_user)
        endpoint = f"/api/chef/custom-requests/{request_id}/"
        self.assertEqual(self.client.patch(endpoint, {"status": "Declined"}, format="json").status_code, 400)
        declined = self.client.patch(endpoint, {"status": "Declined", "message": "I cannot source that ingredient."}, format="json")
        self.assertEqual(declined.status_code, 200, declined.data)
        self.assertEqual(self.client.patch(endpoint, {"status": "Accepted", "quote": "9", "preparation_details": "Cook"}, format="json").status_code, 400)

        self.client.force_authenticate(self.customer_user)
        detail = self.client.get(f"/api/customer/custom-requests/{request_id}/").data
        self.assertEqual(detail["status"], CustomRequest.Status.DECLINED)
        self.assertEqual(detail["message"], "I cannot source that ingredient.")

    def test_customer_directory_lists_only_approved_chefs(self):
        self.client.force_authenticate(self.customer_user)
        response = self.client.get("/api/v1/chefs/")
        self.assertEqual(response.status_code, 200)
        ids = {chef["id"] for chef in response.data}
        self.assertIn(self.chef.pk, ids)
        self.assertIn(self.other_chef.pk, ids)
        self.assertNotIn(self.pending_chef.pk, ids)
        self.assertNotIn("email", response.data[0])

        self.client.force_authenticate(self.chef_user)
        self.assertEqual(self.client.get("/api/v1/chefs/").status_code, 403)
