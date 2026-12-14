import uuid

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from .models import (
    AccountProfile,
    Cart,
    CartItem,
    CentralFulfillment,
    ChefOrder,
    ChefProfile,
    CheckoutOrderItem,
    CustomerOrder,
    CustomerProfile,
    GroceryProduct,
    MenuItem,
    ProductReview,
)


class ProductReviewApiTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()

        def make_customer(username, name):
            user = User.objects.create_user(username=username, first_name=name, password="review-safe-2026")
            account = AccountProfile.objects.create(user=user, role=AccountProfile.Role.CUSTOMER)
            return user, CustomerProfile.objects.create(account=account)

        def make_chef(username):
            user = User.objects.create_user(username=username, first_name=username.title(), password="review-safe-2026")
            account = AccountProfile.objects.create(user=user, role=AccountProfile.Role.CHEF)
            return user, ChefProfile.objects.create(account=account, approval_status=ChefProfile.ApprovalStatus.APPROVED)

        cls.customer_user, cls.customer_profile = make_customer("review-customer", "Review Customer")
        cls.other_customer_user, cls.other_customer_profile = make_customer("review-other-customer", "Other Customer")
        cls.chef_user, cls.chef = make_chef("review-chef")
        cls.other_chef_user, cls.other_chef = make_chef("review-other-chef")

        cls.food = MenuItem.objects.create(
            name="Review Soup", category="Lunch", price="12.50", status=MenuItem.Status.PUBLISHED,
            is_available=True, chef=cls.chef,
        )
        cls.chef_grocery = GroceryProduct.objects.create(
            name="Chef Apples", category="Fruit", price="4.00", unit="kg", stock_quantity=3,
            status=GroceryProduct.Status.PUBLISHED, source_type=GroceryProduct.SourceType.CHEF,
            chef=cls.chef,
        )
        cls.central_grocery = GroceryProduct.objects.create(
            name="Central Rice Review", category="Grains", price="3.00", unit="kg", stock_quantity=3,
            status=GroceryProduct.Status.PUBLISHED, source_type=GroceryProduct.SourceType.CENTRAL,
        )

    def setUp(self):
        self.client = APIClient()
        self.order = CustomerOrder.objects.create(
            customer=self.customer_profile,
            idempotency_key=uuid.uuid4(),
            delivery_name="Review Customer",
            delivery_phone="01712345678",
            delivery_address="Dhaka city address",
            total_amount="12.50",
        )
        self.chef_order = ChefOrder.objects.create(
            customer_order=self.order, chef=self.chef, status=ChefOrder.Status.COMPLETED, subtotal="12.50",
        )
        self.food_item = CheckoutOrderItem.objects.create(
            customer_order=self.order, chef_order=self.chef_order, menu_item=self.food,
            product_type=CheckoutOrderItem.ProductType.FOOD, product_name=self.food.name,
            seller_name="Review Chef", unit_price="12.50", quantity=1, line_total="12.50",
        )
        self.grocery_item = CheckoutOrderItem.objects.create(
            customer_order=self.order, chef_order=self.chef_order, grocery_product=self.chef_grocery,
            product_type=CheckoutOrderItem.ProductType.GROCERY, product_name=self.chef_grocery.name,
            seller_name="Review Chef", unit_label="kg", unit_price="4.00", quantity=1, line_total="4.00",
        )
        self.central_item = CheckoutOrderItem.objects.create(
            customer_order=self.order, grocery_product=self.central_grocery,
            product_type=CheckoutOrderItem.ProductType.GROCERY, product_name=self.central_grocery.name,
            seller_name="Central Catalog", unit_label="kg", unit_price="3.00", quantity=1, line_total="3.00",
        )
        self.central_fulfillment = CentralFulfillment.objects.create(
            order_item=self.central_item, status=CentralFulfillment.Status.FULFILLED,
        )
        self.unfinished_order = CustomerOrder.objects.create(
            customer=self.customer_profile,
            idempotency_key=uuid.uuid4(),
            delivery_name="Review Customer",
            delivery_phone="01712345678",
            delivery_address="Dhaka city address",
            total_amount="12.50",
        )
        self.unfinished_chef_order = ChefOrder.objects.create(
            customer_order=self.unfinished_order, chef=self.chef, status=ChefOrder.Status.PREPARING, subtotal="12.50",
        )
        self.unfinished_item = CheckoutOrderItem.objects.create(
            customer_order=self.unfinished_order, chef_order=self.unfinished_chef_order, menu_item=self.food,
            product_type=CheckoutOrderItem.ProductType.FOOD, product_name=self.food.name,
            seller_name="Review Chef", unit_price="12.50", quantity=1, line_total="12.50",
        )
        self.other_order = CustomerOrder.objects.create(
            customer=self.other_customer_profile,
            idempotency_key=uuid.uuid4(),
            delivery_name="Other Customer",
            delivery_phone="01712345679",
            delivery_address="Other Dhaka address",
            total_amount="12.50",
        )
        other_chef_order = ChefOrder.objects.create(
            customer_order=self.other_order, chef=self.other_chef, status=ChefOrder.Status.COMPLETED, subtotal="12.50",
        )
        self.other_item = CheckoutOrderItem.objects.create(
            customer_order=self.other_order, chef_order=other_chef_order, menu_item=self.food,
            product_type=CheckoutOrderItem.ProductType.FOOD, product_name=self.food.name,
            seller_name="Other Chef", unit_price="12.50", quantity=1, line_total="12.50",
        )

    def create_review(self, order_item_id, rating=5, comment="Fresh and delicious."):
        self.client.force_authenticate(self.customer_user)
        return self.client.post("/api/customer/reviews/", {
            "order_item_id": order_item_id, "rating": rating, "comment": comment,
        }, format="json")

    def test_customer_can_review_only_completed_items_they_bought_once(self):
        not_ready = self.create_review(self.unfinished_item.pk)
        self.assertEqual(not_ready.status_code, 400)
        self.assertEqual(self.create_review(self.other_item.pk).status_code, 404)

        created = self.create_review(self.food_item.pk)
        self.assertEqual(created.status_code, 201, created.data)
        self.assertEqual(ProductReview.objects.get(pk=created.data["id"]).order_item_id, self.food_item.pk)
        self.assertEqual(self.create_review(self.food_item.pk).status_code, 400)
        self.assertEqual(self.create_review(self.grocery_item.pk, rating=0).status_code, 400)
        self.assertEqual(self.create_review(self.grocery_item.pk, rating=6).status_code, 400)
        self.assertEqual(self.create_review(self.grocery_item.pk, comment="x" * 2001).status_code, 400)

    def test_central_item_review_requires_fulfillment_and_does_not_enter_chef_reviews(self):
        self.central_fulfillment.status = CentralFulfillment.Status.PROCESSING
        self.central_fulfillment.save(update_fields=["status"])
        self.assertEqual(self.create_review(self.central_item.pk).status_code, 400)
        self.central_fulfillment.status = CentralFulfillment.Status.FULFILLED
        self.central_fulfillment.save(update_fields=["status"])
        self.assertEqual(self.create_review(self.central_item.pk, rating=4).status_code, 201)
        self.assertEqual(self.create_review(self.food_item.pk, rating=5).status_code, 201)
        self.assertEqual(self.create_review(self.grocery_item.pk, rating=4).status_code, 201)

        self.client.force_authenticate(self.chef_user)
        chef_reviews = self.client.get("/api/chef/reviews/")
        self.assertEqual(chef_reviews.status_code, 200)
        self.assertEqual({row["product_name"] for row in chef_reviews.data}, {self.food.name, self.chef_grocery.name})
        self.assertNotIn(self.central_grocery.name, {row["product_name"] for row in chef_reviews.data})

    def test_review_apis_are_role_scoped_and_marketplace_returns_aggregates(self):
        self.create_review(self.food_item.pk, rating=4, comment="Nice.")
        self.client.force_authenticate(self.other_customer_user)
        self.assertEqual(self.client.get("/api/customer/reviews/").data, [])
        self.assertEqual(self.client.post("/api/customer/reviews/", {"order_item_id": self.food_item.pk, "rating": 5}, format="json").status_code, 404)
        food_reviews = self.client.get(f"/api/v1/foods/{self.food.pk}/reviews/")
        self.assertEqual(food_reviews.status_code, 200)
        self.assertEqual(food_reviews.data[0]["rating"], 4)
        self.assertNotIn("email", food_reviews.data[0])

        product = self.client.get(f"/api/v1/foods/{self.food.pk}/")
        self.assertEqual(product.data["rating"], 4.0)
        self.assertEqual(product.data["review_count"], 1)
        self.assertEqual(self.client.get(f"/api/v1/grocery-products/{self.central_grocery.pk}/").data["rating"], None)

        self.client.force_authenticate(self.chef_user)
        self.assertEqual(self.client.get("/api/customer/reviews/").status_code, 403)
        self.assertEqual(self.client.post("/api/customer/reviews/", {}, format="json").status_code, 403)
        self.assertEqual(self.client.get("/api/v1/foods/").status_code, 403)

    def test_order_details_expose_reviewability_and_existing_review(self):
        self.client.force_authenticate(self.customer_user)
        detail_url = f"/api/customer/orders/{self.order.order_number}/"
        details = self.client.get(detail_url).data
        item = next(row for row in details["items"] if row["id"] == self.food_item.pk)
        self.assertTrue(item["can_review"])
        self.assertIsNone(item["review"])
        self.create_review(self.food_item.pk, rating=3, comment="Okay.")
        refreshed = self.client.get(detail_url).data
        item = next(row for row in refreshed["items"] if row["id"] == self.food_item.pk)
        self.assertFalse(item["can_review"])
        self.assertEqual(item["review"]["rating"], 3)
