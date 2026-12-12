from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken

from .models import AccountProfile, ChefProfile, CustomerProfile, MenuItem
from .marketplace_views import available_foods


User = get_user_model()


class FoodMarketplaceApiTests(TestCase):
    def setUp(self):
        self.customer = self.make_user("customer@example.test", AccountProfile.Role.CUSTOMER)
        self.client = APIClient()
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {AccessToken.for_user(self.customer)}")
        self.approved_chef = self.make_chef("chef@example.test", ChefProfile.ApprovalStatus.APPROVED)

    def make_user(self, email, role):
        user = User.objects.create_user(username=email, email=email, password="test-secret-strong!2026")
        account = AccountProfile.objects.create(user=user, role=role)
        if role == AccountProfile.Role.CUSTOMER:
            CustomerProfile.objects.create(account=account)
        return user

    def make_chef(self, email, approval_status):
        user = User.objects.create_user(username=email, email=email, password="test-secret-strong!2026")
        account = AccountProfile.objects.create(user=user, role=AccountProfile.Role.CHEF)
        return ChefProfile.objects.create(account=account, approval_status=approval_status)

    def add_food(self, chef, name, *, status=MenuItem.Status.PUBLISHED, available=True, price="10.00", category="Home style", featured=False):
        return MenuItem.objects.create(
            chef=chef, name=name, category=category, price=price, status=status,
            is_available=available, is_featured=featured, ingredients="Rice, lentils",
        )

    def test_customer_sees_only_published_available_food_of_approved_chefs(self):
        visible = self.add_food(self.approved_chef, "Published meal", featured=True)
        self.add_food(self.approved_chef, "Draft meal", status=MenuItem.Status.DRAFT)
        self.add_food(self.approved_chef, "Paused meal", available=False)
        for index, status in enumerate((ChefProfile.ApprovalStatus.PENDING, ChefProfile.ApprovalStatus.REJECTED, ChefProfile.ApprovalStatus.SUSPENDED)):
            chef = self.make_chef(f"chef{index}@example.test", status)
            self.add_food(chef, f"Hidden from {status}")
        self.add_food(None, "Unowned legacy meal")

        self.assertEqual(available_foods().count(), 1)
        response = self.client.get("/api/v1/foods/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual([row["id"] for row in response.data], [visible.id])
        self.assertEqual(response.data[0]["chef_name"], "Home Chef")
        self.assertIsNone(response.data[0]["rating"])
        self.assertIsNone(response.data[0]["nutrition_estimate"])
        detail = self.client.get(f"/api/v1/foods/{visible.id}/")
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.data["ingredients"], "Rice, lentils")
        self.assertEqual(self.client.get(f"/api/v1/foods/{self.add_food(self.approved_chef, 'Hidden draft', status=MenuItem.Status.DRAFT).id}/").status_code, 404)

    def test_customer_marketplace_endpoints_are_read_only(self):
        food = self.add_food(self.approved_chef, "Published meal")
        self.assertEqual(self.client.post("/api/v1/foods/", {"name": "Injected"}, format="json").status_code, 405)
        self.assertEqual(self.client.patch(f"/api/v1/foods/{food.id}/", {"name": "Changed"}, format="json").status_code, 405)
        self.assertEqual(self.client.delete(f"/api/v1/foods/{food.id}/").status_code, 405)
        self.assertEqual(MenuItem.objects.get(pk=food.pk).name, "Published meal")

    def test_search_categories_price_and_sort_filters(self):
        cheap = self.add_food(self.approved_chef, "Lentil bowl", price="5.00", category="Bowls")
        expensive = self.add_food(self.approved_chef, "Lentil platter", price="15.00", category="Platters")
        self.add_food(self.approved_chef, "Chicken soup", price="8.00", category="Soups")

        search = self.client.get("/api/v1/foods/?search=lentil&sort=price_asc")
        self.assertEqual([row["id"] for row in search.data], [cheap.id, expensive.id])
        category = self.client.get("/api/v1/foods/?category=Bowls&min_price=4&max_price=6")
        self.assertEqual([row["id"] for row in category.data], [cheap.id])
        newest = self.client.get("/api/v1/foods/?sort=newest")
        self.assertEqual(newest.data[0]["id"], MenuItem.objects.order_by("-created_at", "-id").first().id)
        categories = self.client.get("/api/v1/categories/")
        self.assertEqual({row["name"] for row in categories.data}, {"Bowls", "Platters", "Soups"})
        invalid = self.client.get("/api/v1/foods/?min_price=12&max_price=2")
        self.assertEqual(invalid.status_code, 400)
        unknown = self.client.get("/api/v1/foods/?unexpected=value")
        self.assertEqual(unknown.status_code, 400)

    def test_chef_endpoints_keep_existing_crud_and_new_flags(self):
        chef_user = self.approved_chef.account.user
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {AccessToken.for_user(chef_user)}")
        response = self.client.post("/api/chef/foods/", {
            "name": "Chef meal", "category": "Bowls", "price": "7.00",
            "status": "Published", "is_available": True, "is_featured": True,
        }, format="json")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["chef"], self.approved_chef.id)
        self.assertTrue(response.data["is_featured"])
        self.assertEqual(self.client.get("/api/chef/foods/").status_code, 200)
        unsafe_image = self.client.post("/api/chef/foods/", {
            "name": "Unsafe image", "category": "Bowls", "price": "7.00", "image_url": "ftp://example.org/food.jpg",
        }, format="json")
        self.assertEqual(unsafe_image.status_code, 400)
        # Only the customer read-only endpoint is denied writes; Chef CRUD remains intact.

    def test_non_customer_cannot_browse_customer_marketplace(self):
        chef_user = self.approved_chef.account.user
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {AccessToken.for_user(chef_user)}")
        self.assertEqual(self.client.get("/api/v1/foods/").status_code, 403)
