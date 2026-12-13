from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.test import TestCase
from rest_framework.test import APIClient

from .models import AccountProfile, Cart, CartItem, ChefProfile, CustomerProfile, GroceryProduct, MenuItem


class CustomerCartApiTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.customer = User.objects.create_user(username="cart-customer", password="safe-pass-2026")
        cls.customer_account = AccountProfile.objects.create(user=cls.customer, role=AccountProfile.Role.CUSTOMER)
        cls.customer_profile = CustomerProfile.objects.create(account=cls.customer_account)
        cls.other_customer = User.objects.create_user(username="other-cart-customer", password="safe-pass-2026")
        other_account = AccountProfile.objects.create(user=cls.other_customer, role=AccountProfile.Role.CUSTOMER)
        cls.other_profile = CustomerProfile.objects.create(account=other_account)
        cls.chef_user = User.objects.create_user(username="cart-chef", password="safe-pass-2026")
        chef_account = AccountProfile.objects.create(user=cls.chef_user, role=AccountProfile.Role.CHEF)
        cls.chef = ChefProfile.objects.create(account=chef_account, approval_status=ChefProfile.ApprovalStatus.APPROVED)

        cls.food = MenuItem.objects.create(
            name="Lunch bowl", category="Meals", price="10.50", status=MenuItem.Status.PUBLISHED,
            is_available=True, chef=cls.chef,
        )
        cls.draft_food = MenuItem.objects.create(
            name="Hidden bowl", category="Meals", price="5.00", status=MenuItem.Status.DRAFT,
            is_available=True, chef=cls.chef,
        )
        cls.grocery = GroceryProduct.objects.create(
            name="Fresh greens", category="Vegetables", price="3.25", unit="kg", stock_quantity=5,
            status=GroceryProduct.Status.PUBLISHED, is_available=True,
            source_type=GroceryProduct.SourceType.CENTRAL,
        )
        cls.unavailable_grocery = GroceryProduct.objects.create(
            name="Paused beans", category="Vegetables", price="2.00", unit="kg", stock_quantity=4,
            status=GroceryProduct.Status.PUBLISHED, is_available=False,
            source_type=GroceryProduct.SourceType.CENTRAL,
        )

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(self.customer)

    def add(self, product_type, product_id, quantity=1, **extra):
        return self.client.post(
            "/api/customer/cart/items/",
            {"product_type": product_type, "product_id": product_id, "quantity": quantity, **extra},
            format="json",
        )

    def test_customer_cart_persists_items_and_uses_database_price(self):
        response = self.add("food", self.food.pk, quantity=2, price="0.01")
        self.assertEqual(response.status_code, 201, response.data)
        cart = Cart.objects.get(customer=self.customer_profile)
        item = CartItem.objects.get(cart=cart, menu_item=self.food)
        self.assertEqual(item.quantity, 2)
        self.assertEqual(response.data["items"][0]["unit_price"], "10.50")
        self.assertEqual(response.data["items"][0]["subtotal"], "21.00")
        self.assertEqual(response.data["subtotal"], "21.00")
        self.assertEqual(self.client.get("/api/customer/cart/").data["item_count"], 2)

    def test_duplicate_product_increments_existing_quantity(self):
        first = self.add("food", self.food.pk, quantity=1)
        second = self.add("food", self.food.pk, quantity=2)
        self.assertEqual(first.status_code, 201)
        self.assertEqual(second.status_code, 201)
        self.assertEqual(CartItem.objects.filter(cart__customer=self.customer_profile, menu_item=self.food).count(), 1)
        self.assertEqual(CartItem.objects.get(cart__customer=self.customer_profile, menu_item=self.food).quantity, 3)

    def test_grocery_stock_is_enforced_on_add_and_update(self):
        response = self.add("grocery", self.grocery.pk, quantity=4)
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(self.add("grocery", self.grocery.pk, quantity=2).status_code, 400)
        item = CartItem.objects.get(cart__customer=self.customer_profile, grocery_product=self.grocery)
        self.assertEqual(item.quantity, 4)
        patch = self.client.patch(f"/api/customer/cart/items/{item.pk}/", {"quantity": 6}, format="json")
        self.assertEqual(patch.status_code, 400)
        self.grocery.stock_quantity = 3
        self.grocery.save(update_fields=["stock_quantity"])
        self.assertEqual(self.client.patch(f"/api/customer/cart/items/{item.pk}/", {"quantity": 2}, format="json").status_code, 200)

    def test_invalid_or_unavailable_products_and_quantities_are_rejected(self):
        self.assertEqual(self.add("food", self.draft_food.pk).status_code, 400)
        self.assertEqual(self.add("grocery", self.unavailable_grocery.pk).status_code, 400)
        self.assertEqual(self.add("food", 999999).status_code, 400)
        for value in (0, -1, "not-a-number"):
            with self.subTest(quantity=value):
                self.assertEqual(self.add("food", self.food.pk, quantity=value).status_code, 400)
        self.assertEqual(self.add("unknown", self.food.pk).status_code, 400)

    def test_customer_only_access_and_cart_ownership(self):
        self.assertEqual(self.client.get("/api/customer/cart/").status_code, 200)
        self.client.force_authenticate(self.chef_user)
        self.assertEqual(self.client.get("/api/customer/cart/").status_code, 403)
        self.assertEqual(self.add("food", self.food.pk).status_code, 403)

        self.client.force_authenticate(self.customer)
        item = self.add("food", self.food.pk).data["items"][0]
        self.client.force_authenticate(self.other_customer)
        self.assertEqual(self.client.patch(f"/api/customer/cart/items/{item['id']}/", {"quantity": 2}, format="json").status_code, 404)
        self.assertEqual(self.client.delete(f"/api/customer/cart/items/{item['id']}/").status_code, 404)
        self.assertEqual(CartItem.objects.count(), 1)

    def test_inactive_saved_product_is_flagged_for_removal(self):
        item_id = self.add("food", self.food.pk).data["items"][0]["id"]
        self.food.is_available = False
        self.food.save(update_fields=["is_available"])
        item = self.client.get("/api/customer/cart/").data["items"][0]
        self.assertFalse(item["available"])
        self.assertIsNone(item["image_url"])
        self.assertIn("no longer available", item["availability_message"])
        self.assertEqual(self.client.patch(f"/api/customer/cart/items/{item_id}/", {"quantity": 2}, format="json").status_code, 400)
        self.assertEqual(self.client.delete(f"/api/customer/cart/items/{item_id}/").status_code, 204)

    def test_cart_item_requires_exactly_one_product_and_positive_quantity(self):
        cart = Cart.objects.create(customer=self.customer_profile)
        with self.assertRaises(IntegrityError), transaction.atomic():
            CartItem.objects.create(cart=cart, menu_item=self.food, grocery_product=self.grocery, quantity=1)
        with self.assertRaises(IntegrityError), transaction.atomic():
            CartItem.objects.create(cart=cart, menu_item=self.food, quantity=0)
