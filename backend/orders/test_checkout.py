import uuid
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.test import Client
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from .models import (
    AccountProfile,
    Cart,
    CartItem,
    CentralFulfillment,
    ChefOrder,
    ChefOrderStatusHistory,
    ChefProfile,
    CheckoutOrderItem,
    CustomerOrder,
    CustomerProfile,
    GroceryProduct,
    MenuItem,
    Order,
)


class CustomerCheckoutApiTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.customer = User.objects.create_user(username="checkout-customer", password="safe-pass-2026")
        cls.customer_account = AccountProfile.objects.create(user=cls.customer, role=AccountProfile.Role.CUSTOMER)
        cls.customer_profile = CustomerProfile.objects.create(account=cls.customer_account)
        cls.other_customer = User.objects.create_user(username="checkout-other", password="safe-pass-2026")
        other_account = AccountProfile.objects.create(user=cls.other_customer, role=AccountProfile.Role.CUSTOMER)
        cls.other_customer_profile = CustomerProfile.objects.create(account=other_account)

        cls.chefs = []
        for name in ("checkout-chef-one", "checkout-chef-two", "checkout-chef-three"):
            user = User.objects.create_user(username=name, password="safe-pass-2026")
            account = AccountProfile.objects.create(user=user, role=AccountProfile.Role.CHEF)
            chef = ChefProfile.objects.create(account=account, approval_status=ChefProfile.ApprovalStatus.APPROVED)
            cls.chefs.append((user, chef))
        cls.chef_one_user, cls.chef_one = cls.chefs[0]
        cls.chef_two_user, cls.chef_two = cls.chefs[1]
        cls.chef_three_user, cls.chef_three = cls.chefs[2]

        cls.food_one = MenuItem.objects.create(
            name="Chef One Soup", category="Meals", price="10.50", status=MenuItem.Status.PUBLISHED,
            is_available=True, chef=cls.chef_one,
        )
        cls.food_two = MenuItem.objects.create(
            name="Chef Two Bread", category="Meals", price="6.00", status=MenuItem.Status.PUBLISHED,
            is_available=True, chef=cls.chef_two,
        )
        cls.grocery_chef_two = GroceryProduct.objects.create(
            name="Chef Two Herbs", category="Herbs", price="3.25", unit="packet", stock_quantity=5,
            status=GroceryProduct.Status.PUBLISHED, is_available=True,
            source_type=GroceryProduct.SourceType.CHEF, chef=cls.chef_two,
        )
        cls.central_grocery = GroceryProduct.objects.create(
            name="Central Rice", category="Grains", price="2.00", unit="kg", stock_quantity=6,
            status=GroceryProduct.Status.PUBLISHED, is_available=True,
            source_type=GroceryProduct.SourceType.CENTRAL,
        )
        cls.unavailable_food = MenuItem.objects.create(
            name="Draft meal", category="Meals", price="4.00", status=MenuItem.Status.DRAFT,
            is_available=True, chef=cls.chef_one,
        )

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(self.customer)
        self.cart = Cart.objects.create(customer=self.customer_profile)

    def test_checkout_cors_preflight_allows_idempotency_header(self):
        response = self.client.options(
            "/api/customer/checkout/",
            HTTP_ORIGIN="http://localhost:3000",
            HTTP_ACCESS_CONTROL_REQUEST_METHOD="POST",
            HTTP_ACCESS_CONTROL_REQUEST_HEADERS="authorization,content-type,idempotency-key",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Access-Control-Allow-Origin"], "http://localhost:3000")
        self.assertIn("idempotency-key", response["Access-Control-Allow-Headers"].lower())

    def add_to_cart(self, product, quantity=1):
        return CartItem.objects.create(
            cart=self.cart,
            **({"menu_item": product} if isinstance(product, MenuItem) else {"grocery_product": product}),
            quantity=quantity,
        )

    def checkout(self, key=None, **overrides):
        payload = {
            "delivery_name": "Customer Example",
            "delivery_phone": "+880 1712-345678",
            "delivery_address": "12 Example Road, Dhaka",
            "total_amount": "0.01",
            "payment_method": "online",
            **overrides,
        }
        return self.client.post(
            "/api/customer/checkout/",
            payload,
            format="json",
            HTTP_IDEMPOTENCY_KEY=str(key or uuid.uuid4()),
        )

    def test_checkout_snapshots_current_prices_groups_items_by_chef_and_decrements_stock(self):
        self.add_to_cart(self.food_one, 2)
        self.add_to_cart(self.food_two, 1)
        self.add_to_cart(self.grocery_chef_two, 3)
        self.add_to_cart(self.central_grocery, 1)

        response = self.checkout()
        self.assertEqual(response.status_code, 201, response.data)
        order = CustomerOrder.objects.get(order_number=response.data["order_number"])
        self.assertEqual(order.total_amount, Decimal("38.75"))
        self.assertEqual(order.payment_method, CustomerOrder.PaymentMethod.CASH_ON_DELIVERY)
        self.assertEqual(order.delivery_name, "Customer Example")
        self.assertEqual(order.items.count(), 4)
        self.assertEqual(order.chef_orders.count(), 2)
        self.assertEqual(ChefOrderStatusHistory.objects.filter(chef_order__customer_order=order).count(), 2)
        self.assertEqual(order.items.filter(chef_order__isnull=True).count(), 1)
        self.assertEqual(GroceryProduct.objects.get(pk=self.grocery_chef_two.pk).stock_quantity, 2)
        self.assertEqual(GroceryProduct.objects.get(pk=self.central_grocery.pk).stock_quantity, 5)
        self.assertFalse(CartItem.objects.filter(cart=self.cart).exists())
        snapshot = order.items.get(product_name="Chef One Soup")
        self.assertEqual(snapshot.unit_price, Decimal("10.50"))
        self.assertEqual(snapshot.line_total, Decimal("21.00"))
        self.food_one.price = "99.00"
        self.food_one.save(update_fields=["price"])
        snapshot.refresh_from_db()
        self.assertEqual(snapshot.product_name, "Chef One Soup")
        self.assertEqual(snapshot.unit_price, Decimal("10.50"))
        self.assertEqual(response.data["central_fulfillments"], [{
            "product_name": "Central Rice", "quantity": 1, "status": CentralFulfillment.Status.PENDING,
        }])

    def test_central_grocery_fulfillment_is_customer_visible_and_admin_manageable(self):
        self.add_to_cart(self.central_grocery, 2)
        response = self.checkout()
        order = CustomerOrder.objects.get(order_number=response.data["order_number"])
        item = order.items.get(product_name="Central Rice")
        fulfillment = CentralFulfillment.objects.get(order_item=item)

        self.client.force_authenticate(self.chef_one_user)
        self.assertEqual(self.client.get("/api/chef/checkout-orders/").data, [])
        self.assertEqual(self.client.get("/api/chef/checkout-orders/" + str(fulfillment.pk) + "/").status_code, 404)

        User = get_user_model()
        staff = User.objects.create_superuser(username="fulfillment-staff", email="fulfillment@example.test", password="safe-pass-2026")
        admin_client = Client()
        admin_client.force_login(self.customer)
        self.assertEqual(admin_client.get(reverse("admin:orders_centralfulfillment_changelist")).status_code, 302)
        admin_client.force_login(staff)
        change_url = reverse("admin:orders_centralfulfillment_change", args=[fulfillment.pk])
        page = admin_client.get(reverse("admin:orders_centralfulfillment_changelist"))
        self.assertEqual(page.status_code, 200)
        self.assertContains(page, "Central Rice")
        self.assertContains(page, order.order_number)
        changed = admin_client.post(change_url, {
            "status": CentralFulfillment.Status.PROCESSING,
            "assigned_to": "",
            "internal_notes": "Packed for dispatch",
            "_save": "Save",
        })
        self.assertEqual(changed.status_code, 302)
        fulfillment.refresh_from_db()
        self.assertEqual(fulfillment.status, CentralFulfillment.Status.PROCESSING)
        self.assertEqual(fulfillment.internal_notes, "Packed for dispatch")

        self.client.force_authenticate(self.customer)
        customer_order = self.client.get(f"/api/customer/orders/{order.order_number}/").data
        self.assertEqual(customer_order["central_fulfillments"][0]["status"], CentralFulfillment.Status.PROCESSING)
        self.assertNotIn("internal_notes", str(customer_order))

    def test_cancelling_chef_grocery_order_restores_stock_once(self):
        self.add_to_cart(self.grocery_chef_two, 3)
        order_data = self.checkout().data
        chef_order = ChefOrder.objects.get(customer_order__order_number=order_data["order_number"], chef=self.chef_two)
        self.assertEqual(GroceryProduct.objects.get(pk=self.grocery_chef_two.pk).stock_quantity, 2)

        self.client.force_authenticate(self.chef_two_user)
        first = self.client.patch(
            f"/api/chef/checkout-orders/{chef_order.pk}/status/",
            {"status": ChefOrder.Status.CANCELLED, "reason": "Unable to fulfil today."},
            format="json",
        )
        self.assertEqual(first.status_code, 200, first.data)
        self.assertEqual(GroceryProduct.objects.get(pk=self.grocery_chef_two.pk).stock_quantity, 5)
        chef_order.refresh_from_db()
        self.assertEqual(chef_order.status, ChefOrder.Status.CANCELLED)
        self.assertIsNotNone(chef_order.stock_restored_at)
        self.assertEqual(first.data["status_history"][-1]["reason"], "Unable to fulfil today.")

        retry = self.client.patch(
            f"/api/chef/checkout-orders/{chef_order.pk}/status/",
            {"status": ChefOrder.Status.CANCELLED, "reason": "Retry"},
            format="json",
        )
        self.assertEqual(retry.status_code, 400, retry.data)
        self.assertEqual(GroceryProduct.objects.get(pk=self.grocery_chef_two.pk).stock_quantity, 5)
        self.assertEqual(ChefOrderStatusHistory.objects.filter(chef_order=chef_order).count(), 2)
        self.client.force_authenticate(self.customer)
        customer_detail = self.client.get(f"/api/customer/orders/{order_data['order_number']}/").data
        self.assertEqual(customer_detail["chef_orders"][0]["status_history"][-1]["reason"], "Unable to fulfil today.")

    def test_existing_cancellation_without_reason_remains_supported(self):
        self.add_to_cart(self.grocery_chef_two, 1)
        order_data = self.checkout().data
        chef_order = ChefOrder.objects.get(customer_order__order_number=order_data["order_number"], chef=self.chef_two)
        self.client.force_authenticate(self.chef_two_user)
        response = self.client.patch(
            f"/api/chef/checkout-orders/{chef_order.pk}/status/",
            {"status": ChefOrder.Status.CANCELLED},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["status_history"][-1]["reason"], "")
        self.assertEqual(GroceryProduct.objects.get(pk=self.grocery_chef_two.pk).stock_quantity, 5)

    def test_rejected_cancellation_does_not_restore_stock_or_change_status(self):
        self.add_to_cart(self.grocery_chef_two, 3)
        order_data = self.checkout().data
        chef_order = ChefOrder.objects.get(customer_order__order_number=order_data["order_number"], chef=self.chef_two)
        self.client.force_authenticate(self.chef_two_user)
        accepted = self.client.patch(
            f"/api/chef/checkout-orders/{chef_order.pk}/status/",
            {"status": ChefOrder.Status.ACCEPTED},
            format="json",
        )
        self.assertEqual(accepted.status_code, 200)
        preparing = self.client.patch(
            f"/api/chef/checkout-orders/{chef_order.pk}/status/",
            {"status": ChefOrder.Status.PREPARING},
            format="json",
        )
        self.assertEqual(preparing.status_code, 200)
        rejected = self.client.patch(
            f"/api/chef/checkout-orders/{chef_order.pk}/status/",
            {"status": ChefOrder.Status.CANCELLED, "reason": "Too late to cancel."},
            format="json",
        )
        self.assertEqual(rejected.status_code, 400)
        chef_order.refresh_from_db()
        self.assertEqual(chef_order.status, ChefOrder.Status.PREPARING)
        self.assertIsNone(chef_order.stock_restored_at)
        self.assertEqual(GroceryProduct.objects.get(pk=self.grocery_chef_two.pk).stock_quantity, 2)

    def test_rejection_requires_reason_restores_stock_and_is_visible_to_customer(self):
        self.add_to_cart(self.grocery_chef_two, 2)
        order_data = self.checkout().data
        order = CustomerOrder.objects.get(order_number=order_data["order_number"])
        chef_order = order.chef_orders.get(chef=self.chef_two)
        self.client.force_authenticate(self.chef_two_user)

        missing_reason = self.client.patch(
            f"/api/chef/checkout-orders/{chef_order.pk}/status/",
            {"status": ChefOrder.Status.REJECTED},
            format="json",
        )
        self.assertEqual(missing_reason.status_code, 400)
        self.assertEqual(chef_order.status, ChefOrder.Status.NEW)
        self.assertEqual(GroceryProduct.objects.get(pk=self.grocery_chef_two.pk).stock_quantity, 3)

        rejected = self.client.patch(
            f"/api/chef/checkout-orders/{chef_order.pk}/status/",
            {"status": ChefOrder.Status.REJECTED, "reason": "Ingredient unavailable."},
            format="json",
        )
        self.assertEqual(rejected.status_code, 200, rejected.data)
        self.assertEqual(GroceryProduct.objects.get(pk=self.grocery_chef_two.pk).stock_quantity, 5)
        history = rejected.data["status_history"]
        self.assertEqual([event["status"] for event in history], [ChefOrder.Status.NEW, ChefOrder.Status.REJECTED])
        self.assertTrue(history[0]["is_baseline"] is False)
        self.assertEqual(history[-1]["reason"], "Ingredient unavailable.")

        self.client.force_authenticate(self.customer)
        detail = self.client.get(f"/api/customer/orders/{order.order_number}/").data
        self.assertEqual(detail["status"], ChefOrder.Status.REJECTED)
        self.assertEqual(detail["chef_orders"][0]["status_history"][-1]["reason"], "Ingredient unavailable.")

    def test_multi_chef_completed_rejected_and_cancelled_orders_aggregate_as_partially_completed(self):
        self.add_to_cart(self.food_one)
        self.add_to_cart(self.food_two)
        food_three = MenuItem.objects.create(
            name="Chef Three Cake", category="Dessert", price="8.00", status=MenuItem.Status.PUBLISHED,
            is_available=True, chef=self.chef_three,
        )
        self.add_to_cart(food_three)
        order_data = self.checkout().data
        order = CustomerOrder.objects.get(order_number=order_data["order_number"])
        first_chef_order = order.chef_orders.get(chef=self.chef_one)
        second_chef_order = order.chef_orders.get(chef=self.chef_two)
        third_chef_order = order.chef_orders.get(chef=self.chef_three)

        self.client.force_authenticate(self.chef_one_user)
        for next_status in (ChefOrder.Status.ACCEPTED, ChefOrder.Status.PREPARING, ChefOrder.Status.READY, ChefOrder.Status.COMPLETED):
            response = self.client.patch(
                f"/api/chef/checkout-orders/{first_chef_order.pk}/status/",
                {"status": next_status},
                format="json",
            )
            self.assertEqual(response.status_code, 200, response.data)

        self.client.force_authenticate(self.chef_two_user)
        self.assertEqual(self.client.patch(
            f"/api/chef/checkout-orders/{second_chef_order.pk}/status/",
            {"status": ChefOrder.Status.REJECTED, "reason": "Chef unavailable."},
            format="json",
        ).status_code, 200)

        self.client.force_authenticate(self.chef_three_user)
        self.assertEqual(self.client.patch(
            f"/api/chef/checkout-orders/{third_chef_order.pk}/status/",
            {"status": ChefOrder.Status.CANCELLED, "reason": "Unexpected closure."},
            format="json",
        ).status_code, 200)

        self.client.force_authenticate(self.customer)
        customer_order = self.client.get(f"/api/customer/orders/{order.order_number}/").data
        self.assertEqual(customer_order["status"], "Partially completed")
        chef_history = customer_order["chef_orders"]
        self.assertEqual(chef_history[0]["status"], ChefOrder.Status.COMPLETED)
        self.assertEqual(chef_history[1]["status"], ChefOrder.Status.REJECTED)
        self.assertEqual(chef_history[1]["status_history"][-1]["reason"], "Chef unavailable.")
        self.assertEqual(chef_history[2]["status"], ChefOrder.Status.CANCELLED)
        self.assertEqual(chef_history[2]["status_history"][-1]["reason"], "Unexpected closure.")

    def test_customer_cannot_change_order_status_and_history_is_read_only(self):
        self.add_to_cart(self.food_one)
        order_data = self.checkout().data
        chef_order_id = order_data["chef_orders"][0]["id"]
        before = ChefOrderStatusHistory.objects.count()
        response = self.client.patch(
            f"/api/chef/checkout-orders/{chef_order_id}/status/",
            {"status": ChefOrder.Status.ACCEPTED},
            format="json",
        )
        self.assertEqual(response.status_code, 403)
        self.assertEqual(ChefOrderStatusHistory.objects.count(), before)

    def test_idempotency_replays_same_order_without_reducing_stock_twice(self):
        self.add_to_cart(self.grocery_chef_two, 2)
        key = uuid.uuid4()
        first = self.checkout(key)
        stock_after_first = GroceryProduct.objects.get(pk=self.grocery_chef_two.pk).stock_quantity
        replay = self.checkout(key)
        self.assertEqual(first.status_code, 201, first.data)
        self.assertEqual(replay.status_code, 200, replay.data)
        self.assertEqual(first.data["order_number"], replay.data["order_number"])
        self.assertEqual(CustomerOrder.objects.count(), 1)
        self.assertEqual(CheckoutOrderItem.objects.count(), 1)
        self.assertEqual(GroceryProduct.objects.get(pk=self.grocery_chef_two.pk).stock_quantity, stock_after_first)

    def test_failed_checkout_preserves_cart_and_does_not_create_order(self):
        item = self.add_to_cart(self.grocery_chef_two, 4)
        self.grocery_chef_two.stock_quantity = 2
        self.grocery_chef_two.save(update_fields=["stock_quantity"])
        response = self.checkout()
        self.assertEqual(response.status_code, 400)
        self.assertTrue(CartItem.objects.filter(pk=item.pk).exists())
        self.assertEqual(CustomerOrder.objects.count(), 0)
        self.assertEqual(GroceryProduct.objects.get(pk=self.grocery_chef_two.pk).stock_quantity, 2)

    def test_unpublished_products_and_invalid_delivery_values_are_rejected(self):
        self.add_to_cart(self.unavailable_food)
        response = self.checkout()
        self.assertEqual(response.status_code, 400)
        self.assertEqual(CartItem.objects.filter(cart=self.cart).count(), 1)
        self.assertEqual(CustomerOrder.objects.count(), 0)

        self.assertEqual(self.checkout(delivery_name=" ").status_code, 400)
        self.assertEqual(self.checkout(delivery_phone="not a phone").status_code, 400)
        self.assertEqual(self.checkout(delivery_address="short").status_code, 400)
        self.assertEqual(self.checkout(key="not-a-uuid").status_code, 400)

    def test_customer_orders_are_private_and_chefs_only_see_their_own_seller_group(self):
        self.add_to_cart(self.food_one)
        self.add_to_cart(self.food_two)
        response = self.checkout()
        order = CustomerOrder.objects.get(order_number=response.data["order_number"])

        self.client.force_authenticate(self.chef_one_user)
        chef_one_orders = self.client.get("/api/chef/checkout-orders/")
        self.assertEqual(chef_one_orders.status_code, 200)
        self.assertEqual(len(chef_one_orders.data), 1)
        self.assertEqual([item["product_name"] for item in chef_one_orders.data[0]["items"]], ["Chef One Soup"])
        self.assertNotIn("Chef Two Bread", str(chef_one_orders.data))
        self.assertEqual(self.client.get(f"/api/chef/checkout-orders/{order.chef_orders.get(chef=self.chef_two).pk}/").status_code, 404)

        self.client.force_authenticate(self.chef_two_user)
        chef_two_orders = self.client.get("/api/chef/checkout-orders/")
        self.assertEqual(len(chef_two_orders.data[0]["items"]), 1)
        self.assertEqual(chef_two_orders.data[0]["items"][0]["product_name"], "Chef Two Bread")

        self.client.force_authenticate(self.customer)
        self.assertEqual(self.client.get("/api/customer/orders/").data[0]["order_number"], order.order_number)
        self.client.force_authenticate(self.other_customer)
        self.assertEqual(self.client.get("/api/customer/orders/").data, [])
        self.assertEqual(self.client.get(f"/api/customer/orders/{order.order_number}/").status_code, 404)

    def test_customer_cannot_use_chef_checkout_order_api_and_chef_cannot_checkout(self):
        self.assertEqual(self.client.get("/api/chef/checkout-orders/").status_code, 403)
        self.assertEqual(self.client.post("/api/chef/checkout-orders/1/status/", {"status": "Accepted"}, format="json").status_code, 403)
        self.client.force_authenticate(self.chef_one_user)
        self.assertEqual(self.checkout().status_code, 403)

    def test_chef_checkout_status_transitions_are_owner_scoped(self):
        self.add_to_cart(self.food_one)
        order = self.checkout().data
        chef_order_id = order["chef_orders"][0]["id"]
        self.client.force_authenticate(self.chef_one_user)
        self.assertEqual(self.client.patch(f"/api/chef/checkout-orders/{chef_order_id}/status/", {"status": "Accepted"}, format="json").status_code, 200)
        self.assertEqual(self.client.patch(f"/api/chef/checkout-orders/{chef_order_id}/status/", {"status": "Completed"}, format="json").status_code, 400)
        self.client.force_authenticate(self.chef_three_user)
        self.assertEqual(self.client.patch(f"/api/chef/checkout-orders/{chef_order_id}/status/", {"status": "Accepted"}, format="json").status_code, 404)

    def test_existing_legacy_chef_order_api_is_unchanged(self):
        legacy_order = Order.objects.create(
            order_number="LEGACY-101", customer_name="Legacy Customer", food_name="Legacy Food",
            quantity=1, pickup_time=timezone.now(), total_amount="12.00", chef=self.chef_one,
        )
        self.client.force_authenticate(self.chef_one_user)
        response = self.client.get("/api/chef/orders/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data[0]["id"], legacy_order.pk)
