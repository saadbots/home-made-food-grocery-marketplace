from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from .models import AccountProfile, ChefProfile, GroceryProduct


class GroceryMarketplaceTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.customer = User.objects.create_user(username="g-customer@test.invalid", email="g-customer@test.invalid", password="safe-demo-pass-1")
        cls.customer.account_profile = AccountProfile.objects.create(user=cls.customer, role=AccountProfile.Role.CUSTOMER)
        cls.chef_a_user = User.objects.create_user(username="g-chef-a@test.invalid", email="g-chef-a@test.invalid", password="safe-demo-pass-1")
        cls.chef_a_account = AccountProfile.objects.create(user=cls.chef_a_user, role=AccountProfile.Role.CHEF)
        cls.chef_a = ChefProfile.objects.create(account=cls.chef_a_account, approval_status=ChefProfile.ApprovalStatus.APPROVED)
        cls.chef_b_user = User.objects.create_user(username="g-chef-b@test.invalid", email="g-chef-b@test.invalid", password="safe-demo-pass-1")
        cls.chef_b_account = AccountProfile.objects.create(user=cls.chef_b_user, role=AccountProfile.Role.CHEF)
        cls.chef_b = ChefProfile.objects.create(account=cls.chef_b_account, approval_status=ChefProfile.ApprovalStatus.APPROVED)
        cls.central = GroceryProduct.objects.create(name="Rice", category="Grains", price="50", unit="kg", stock_quantity=5, status="Published", source_type="central")
        cls.public_chef = GroceryProduct.objects.create(name="Home greens", category="Vegetables", price="80", unit="kg", stock_quantity=3, status="Published", source_type="chef", chef=cls.chef_a)

    def setUp(self):
        self.client = APIClient()

    def as_customer(self):
        self.client.force_authenticate(self.customer)

    def test_customer_sees_only_published_available_in_stock_central_and_approved_chef_items(self):
        hidden = [
            GroceryProduct.objects.create(name="Draft", category="x", price=2, unit="kg", stock_quantity=2, status="Draft", source_type="central"),
            GroceryProduct.objects.create(name="Paused", category="x", price=2, unit="kg", stock_quantity=2, status="Published", is_available=False, source_type="central"),
            GroceryProduct.objects.create(name="Out", category="x", price=2, unit="kg", stock_quantity=0, status="Published", source_type="central"),
        ]
        for status in (ChefProfile.ApprovalStatus.PENDING, ChefProfile.ApprovalStatus.REJECTED, ChefProfile.ApprovalStatus.SUSPENDED):
            user = get_user_model().objects.create_user(username=f"{status}-g", password="safe-demo-pass-1")
            account = AccountProfile.objects.create(user=user, role="chef")
            chef = ChefProfile.objects.create(account=account, approval_status=status)
            hidden.append(GroceryProduct.objects.create(name=f"{status} chef", category="x", price=2, unit="kg", stock_quantity=2, status="Published", source_type="chef", chef=chef))
        self.as_customer()
        response = self.client.get("/api/v1/grocery-products/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual({item["id"] for item in response.data}, {self.central.id, self.public_chef.id})
        self.assertFalse({item.id for item in hidden} & {item["id"] for item in response.data})

    def test_chef_created_published_listing_is_saved_and_returned_to_customers(self):
        self.client.force_authenticate(self.chef_a_user)
        created_response = self.client.post("/api/chef/grocery-products/", {
            "name": "Published greens", "category": "Vegetables", "price": "84.00", "unit": "kg",
            "stock_quantity": 6, "is_available": True,
        }, format="json")
        self.assertEqual(created_response.status_code, 201)
        product_id = created_response.data["id"]
        product = GroceryProduct.objects.get(pk=product_id)
        self.assertEqual(product.chef_id, self.chef_a.id)
        self.assertEqual(product.source_type, GroceryProduct.SourceType.CHEF)
        self.assertEqual(product.status, GroceryProduct.Status.DRAFT)

        publish_response = self.client.patch(f"/api/chef/grocery-products/{product_id}/", {"status": "Published"}, format="json")
        self.assertEqual(publish_response.status_code, 200)
        product.refresh_from_db()
        self.assertEqual(product.status, GroceryProduct.Status.PUBLISHED)
        self.assertTrue(product.is_available)

        self.as_customer()
        response = self.client.get("/api/v1/grocery-products/")
        self.assertEqual(response.status_code, 200)
        published = next(item for item in response.data if item["id"] == product_id)
        self.assertEqual(published["source_type"], "chef")
        self.assertEqual(published["chef_name"], "Home Chef")
        self.assertEqual(published["source_label"], "Sold by Home Chef")
        central = next(item for item in response.data if item["id"] == self.central.id)
        self.assertEqual(central["source_label"], "Central Catalog")

        self.client.force_authenticate(self.chef_a_user)
        self.client.patch(f"/api/chef/grocery-products/{product_id}/", {"is_available": False}, format="json")
        self.as_customer()
        self.assertNotIn(product_id, {item["id"] for item in self.client.get("/api/v1/grocery-products/").data})

    def test_customer_cannot_mutate_grocery_products(self):
        self.as_customer()
        for method in ("post", "patch", "delete"):
            response = getattr(self.client, method)(f"/api/v1/grocery-products/{self.central.id}/", {}, format="json")
            self.assertIn(response.status_code, (401, 403, 405))
        self.central.refresh_from_db()
        self.assertEqual(self.central.name, "Rice")
        self.assertEqual(self.client.get("/api/chef/grocery-products/").status_code, 403)

    def test_search_category_price_sort_categories_and_details(self):
        self.as_customer()
        self.assertEqual(len(self.client.get("/api/v1/grocery-products/?search=greens").data), 1)
        self.assertEqual(len(self.client.get("/api/v1/grocery-products/?category=Grains&min_price=49&max_price=51").data), 1)
        self.assertEqual(self.client.get("/api/v1/grocery-products/?min_price=90&max_price=40").status_code, 400)
        self.assertEqual(self.client.get("/api/v1/grocery-products/?sort=unknown").status_code, 400)
        self.assertEqual(self.client.get("/api/v1/grocery-products/?other=true").status_code, 400)
        self.assertEqual(self.client.get(f"/api/v1/grocery-products/{self.central.id}/").status_code, 200)
        self.assertEqual(self.client.get("/api/v1/grocery-categories/").status_code, 200)

    def test_chef_crud_is_scoped_and_assigns_owner_on_create(self):
        self.client.force_authenticate(self.chef_a_user)
        for path in ("/api/chef/orders/", "/api/chef/foods/", "/api/chef/inventory/", "/api/chef/custom-requests/"):
            self.assertEqual(self.client.get(path).status_code, 200, path)
        response = self.client.post("/api/chef/grocery-products/", {"name": "Beans", "category": "Vegetables", "price": "75.00", "unit": "kg", "stock_quantity": 4}, format="json")
        self.assertEqual(response.status_code, 201)
        unsafe = self.client.post("/api/chef/grocery-products/", {"name": "Unsafe image", "category": "Vegetables", "price": "75.00", "unit": "kg", "image_url": "ftp://example.invalid/item.png"}, format="json")
        self.assertEqual(unsafe.status_code, 400)
        created = GroceryProduct.objects.get(pk=response.data["id"])
        self.assertEqual(created.chef_id, self.chef_a.id)
        self.assertEqual(created.source_type, GroceryProduct.SourceType.CHEF)
        response = self.client.patch(f"/api/chef/grocery-products/{created.id}/", {"stock_quantity": 7, "status": "Published"}, format="json")
        self.assertEqual(response.status_code, 200)
        created.refresh_from_db()
        self.assertEqual(created.stock_quantity, 7)
        other_seller = GroceryProduct.objects.create(name="Other chef potatoes", category="Vegetables", price=30, unit="kg", stock_quantity=4, status="Published", source_type="chef", chef=self.chef_b)
        self.assertEqual(self.client.get("/api/chef/grocery-marketplace/").status_code, 200)
        browse = self.client.get("/api/chef/grocery-marketplace/")
        self.assertIn(self.central.id, {item["id"] for item in browse.data})
        self.assertIn(other_seller.id, {item["id"] for item in browse.data})
        self.assertNotIn(self.public_chef.id, {item["id"] for item in browse.data})
        self.assertEqual(self.client.get("/api/chef/grocery-marketplace/categories/").status_code, 200)
        self.assertEqual(self.client.patch(f"/api/chef/grocery-marketplace/{self.central.id}/", {"name": "Modified central"}, format="json").status_code, 405)
        self.assertEqual(self.client.patch(f"/api/chef/grocery-products/{self.central.id}/", {"name": "Modified central"}, format="json").status_code, 404)
        self.assertEqual(self.client.delete(f"/api/chef/grocery-products/{self.central.id}/").status_code, 404)
        self.assertEqual(self.client.get(f"/api/chef/grocery-products/{self.public_chef.id}/").status_code, 200)
        self.assertEqual(self.client.get(f"/api/chef/grocery-products/{self.central.id}/").status_code, 404)
        self.client.force_authenticate(self.chef_b_user)
        self.assertEqual(self.client.get(f"/api/chef/grocery-products/{created.id}/").status_code, 404)
        self.assertEqual(self.client.patch(f"/api/chef/grocery-products/{created.id}/", {"name": "Stolen"}, format="json").status_code, 404)
        self.assertEqual(self.client.delete(f"/api/chef/grocery-products/{created.id}/").status_code, 404)

    def test_pending_chef_cannot_use_chef_business_api(self):
        user = get_user_model().objects.create_user(username="pending-business", password="safe-demo-pass-1")
        account = AccountProfile.objects.create(user=user, role="chef")
        ChefProfile.objects.create(account=account, approval_status="pending")
        self.client.force_authenticate(user)
        self.assertEqual(self.client.get("/api/chef/grocery-products/").status_code, 403)
        self.assertEqual(self.client.get("/api/chef/grocery-marketplace/").status_code, 403)
        self.assertEqual(self.client.post("/api/chef/grocery-products/", {"name": "x"}, format="json").status_code, 403)

    @override_settings(DEBUG=True, ENVIRONMENT="development")
    def test_seed_command_is_repeatable_and_preserves_existing_values(self):
        item = GroceryProduct.objects.create(seed_key="rice-coarse", name="Manually curated rice", category="Grains", price=88, unit="kg", stock_quantity=8, status="Draft", source_type="central")
        call_command("seed_grocery_catalog", verbosity=0)
        call_command("seed_grocery_catalog", verbosity=0)
        item.refresh_from_db()
        self.assertEqual(item.name, "Manually curated rice")
        self.assertEqual(item.price, 88)
        self.assertEqual(item.status, "Draft")
        self.assertEqual(GroceryProduct.objects.filter(seed_key="rice-coarse").count(), 1)
        self.assertFalse(GroceryProduct.objects.filter(seed_key__isnull=False, chef__isnull=False).exists())

    @override_settings(DEBUG=False, ENVIRONMENT="production")
    def test_seed_command_refuses_production(self):
        with self.assertRaises(CommandError):
            call_command("seed_grocery_catalog", verbosity=0)
