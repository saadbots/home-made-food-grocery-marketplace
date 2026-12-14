import re
import uuid
from collections import defaultdict
from decimal import Decimal

from django.core.exceptions import ObjectDoesNotExist
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .grocery_views import marketplace_grocery_products
from .marketplace_views import available_foods
from .models import (
    Cart,
    CartItem,
    CentralFulfillment,
    ChefOrder,
    ChefOrderStatusHistory,
    CheckoutOrderItem,
    CustomerOrder,
    ChefProfile,
    GroceryProduct,
    MenuItem,
)
from .permissions import IsApprovedChef, IsCustomer
from .reviews_api import review_is_eligible


class CheckoutRequestSerializer(serializers.Serializer):
    delivery_name = serializers.CharField(min_length=2, max_length=100, trim_whitespace=True)
    delivery_phone = serializers.CharField(min_length=7, max_length=30, trim_whitespace=True)
    delivery_address = serializers.CharField(min_length=8, max_length=500, trim_whitespace=True)

    def validate_delivery_name(self, value):
        if not value.strip():
            raise serializers.ValidationError("Enter the name for delivery.")
        return value.strip()

    def validate_delivery_phone(self, value):
        value = value.strip()
        if not re.fullmatch(r"[0-9+()\-\s]{7,30}", value) or not 7 <= sum(character.isdigit() for character in value) <= 15:
            raise serializers.ValidationError("Enter a valid phone number with 7 to 15 digits.")
        return value

    def validate_delivery_address(self, value):
        value = value.strip()
        if len(value) < 8:
            raise serializers.ValidationError("Enter a complete delivery address.")
        return value


class ChefCheckoutOrderStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=ChefOrder.Status.choices)
    reason = serializers.CharField(required=False, allow_blank=True, max_length=500, trim_whitespace=True)

    def validate(self, attrs):
        requires_reason = attrs["status"] == ChefOrder.Status.REJECTED
        reason = attrs.get("reason", "").strip()
        if requires_reason and not reason:
            raise serializers.ValidationError({"reason": "A reason is required when rejecting an order."})
        if attrs["status"] not in (ChefOrder.Status.REJECTED, ChefOrder.Status.CANCELLED) and reason:
            raise serializers.ValidationError({"reason": "A reason is only accepted for rejection or cancellation."})
        attrs["reason"] = reason
        return attrs


class ChefOrderStatusHistorySerializer(serializers.ModelSerializer):
    status = serializers.CharField(source="to_status", read_only=True)

    class Meta:
        model = ChefOrderStatusHistory
        fields = ("from_status", "status", "reason", "is_baseline", "created_at")


class CheckoutOrderItemSerializer(serializers.ModelSerializer):
    can_review = serializers.SerializerMethodField()
    review = serializers.SerializerMethodField()

    class Meta:
        model = CheckoutOrderItem
        fields = (
            "id", "product_type", "product_name", "seller_name", "unit_label",
            "unit_price", "quantity", "line_total", "can_review", "review",
        )

    def get_can_review(self, obj):
        try:
            obj.product_review
            return False
        except ObjectDoesNotExist:
            return review_is_eligible(obj)

    def get_review(self, obj):
        try:
            review = obj.product_review
        except ObjectDoesNotExist:
            return None
        return {"id": review.pk, "rating": review.rating, "comment": review.comment, "created_at": review.created_at}


class ChefOrderSummarySerializer(serializers.ModelSerializer):
    chef_name = serializers.SerializerMethodField()
    status_history = ChefOrderStatusHistorySerializer(many=True, read_only=True)

    class Meta:
        model = ChefOrder
        fields = ("id", "chef_name", "status", "subtotal", "status_history")

    def get_chef_name(self, obj):
        user = obj.chef.account.user
        return user.get_full_name().strip() or "Home Chef"


def _customer_order_status(order):
    statuses = [seller_order.status for seller_order in order.chef_orders.all()]
    for item in order.items.all():
        if item.chef_order_id is None and item.product_type == CheckoutOrderItem.ProductType.GROCERY:
            fulfillment = getattr(item, "central_fulfillment", None)
            if fulfillment is None or fulfillment.status == CentralFulfillment.Status.PENDING:
                statuses.append(ChefOrder.Status.NEW)
            elif fulfillment.status == CentralFulfillment.Status.PROCESSING:
                statuses.append(ChefOrder.Status.PREPARING)
            elif fulfillment.status == CentralFulfillment.Status.FULFILLED:
                statuses.append(ChefOrder.Status.COMPLETED)
    if not statuses:
        return ChefOrder.Status.NEW
    terminal = {
        ChefOrder.Status.COMPLETED,
        ChefOrder.Status.REJECTED,
        ChefOrder.Status.CANCELLED,
    }
    if all(value in terminal for value in statuses):
        if all(value == ChefOrder.Status.COMPLETED for value in statuses):
            return ChefOrder.Status.COMPLETED
        if ChefOrder.Status.COMPLETED in statuses:
            return "Partially completed"
        if all(value == ChefOrder.Status.REJECTED for value in statuses):
            return ChefOrder.Status.REJECTED
        return ChefOrder.Status.CANCELLED
    active = [value for value in statuses if value not in terminal]
    if not active:
        return ChefOrder.Status.COMPLETED
    for value in (ChefOrder.Status.NEW, ChefOrder.Status.ACCEPTED, ChefOrder.Status.PREPARING, ChefOrder.Status.READY):
        if value in active:
            return value
    return ChefOrder.Status.NEW


class CustomerOrderListSerializer(serializers.ModelSerializer):
    status = serializers.SerializerMethodField()
    item_count = serializers.SerializerMethodField()

    class Meta:
        model = CustomerOrder
        fields = ("order_number", "created_at", "status", "payment_method", "total_amount", "item_count")

    def get_status(self, obj):
        return _customer_order_status(obj)

    def get_item_count(self, obj):
        return sum(item.quantity for item in obj.items.all())


class CustomerOrderDetailSerializer(CustomerOrderListSerializer):
    items = CheckoutOrderItemSerializer(many=True, read_only=True)
    chef_orders = ChefOrderSummarySerializer(many=True, read_only=True)
    central_fulfillments = serializers.SerializerMethodField()
    central_fulfillment_pending = serializers.SerializerMethodField()

    class Meta(CustomerOrderListSerializer.Meta):
        fields = CustomerOrderListSerializer.Meta.fields + (
            "delivery_name", "delivery_phone", "delivery_address", "items", "chef_orders",
            "central_fulfillments", "central_fulfillment_pending",
        )

    def get_central_fulfillments(self, obj):
        fulfillment_rows = []
        for item in obj.items.all():
            if item.chef_order_id is None and item.product_type == CheckoutOrderItem.ProductType.GROCERY:
                fulfillment = getattr(item, "central_fulfillment", None)
                fulfillment_rows.append({
                    "product_name": item.product_name,
                    "quantity": item.quantity,
                    "status": fulfillment.status if fulfillment else CentralFulfillment.Status.PENDING,
                })
        return fulfillment_rows

    def get_central_fulfillment_pending(self, obj):
        return any(row["status"] != CentralFulfillment.Status.FULFILLED for row in self.get_central_fulfillments(obj))


class ChefCheckoutOrderItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = CheckoutOrderItem
        fields = ("id", "product_type", "product_name", "unit_label", "unit_price", "quantity", "line_total")


class ChefCheckoutOrderSerializer(serializers.ModelSerializer):
    order_number = serializers.CharField(source="customer_order.order_number", read_only=True)
    created_at = serializers.DateTimeField(source="customer_order.created_at", read_only=True)
    delivery_name = serializers.CharField(source="customer_order.delivery_name", read_only=True)
    delivery_phone = serializers.CharField(source="customer_order.delivery_phone", read_only=True)
    delivery_address = serializers.CharField(source="customer_order.delivery_address", read_only=True)
    payment_method = serializers.CharField(source="customer_order.payment_method", read_only=True)
    items = ChefCheckoutOrderItemSerializer(many=True, read_only=True)
    status_history = ChefOrderStatusHistorySerializer(many=True, read_only=True)

    class Meta:
        model = ChefOrder
        fields = (
            "id", "order_number", "created_at", "delivery_name", "delivery_phone", "delivery_address",
            "payment_method", "status", "subtotal", "items", "status_history",
        )


def _customer_for_user(user):
    try:
        return user.account_profile.customer
    except ObjectDoesNotExist as error:
        raise PermissionDenied("A Customer profile is required to place orders.") from error


def _cart_for_customer(customer, *, lock=False):
    cart, _ = Cart.objects.get_or_create(customer=customer)
    return Cart.objects.select_for_update().get(pk=cart.pk) if lock else cart


def _available_food(product_id):
    return available_foods().filter(pk=product_id).first()


def _available_grocery(product_id):
    return marketplace_grocery_products().filter(pk=product_id).first()


def _order_queryset():
    return CustomerOrder.objects.prefetch_related(
        "items",
        "items__central_fulfillment",
        "items__chef_order",
        "items__product_review",
        "chef_orders__chef__account__user",
        "chef_orders__status_history",
    )


class CustomerCheckoutView(APIView):
    permission_classes = [IsAuthenticated, IsCustomer]

    def post(self, request):
        checkout = CheckoutRequestSerializer(data=request.data)
        checkout.is_valid(raise_exception=True)
        try:
            idempotency_key = uuid.UUID(request.headers.get("Idempotency-Key", ""))
        except (ValueError, AttributeError) as error:
            raise serializers.ValidationError({"Idempotency-Key": "A valid UUID idempotency key is required."}) from error

        customer = _customer_for_user(request.user)
        with transaction.atomic():
            existing = _order_queryset().filter(customer=customer, idempotency_key=idempotency_key).first()
            if existing:
                return Response(CustomerOrderDetailSerializer(existing).data, status=status.HTTP_200_OK)

            cart = _cart_for_customer(customer, lock=True)
            existing = _order_queryset().filter(customer=customer, idempotency_key=idempotency_key).first()
            if existing:
                return Response(CustomerOrderDetailSerializer(existing).data, status=status.HTTP_200_OK)

            cart_items = list(CartItem.objects.select_for_update().filter(cart=cart).order_by("id"))
            if not cart_items:
                raise serializers.ValidationError({"cart": "Your cart is empty."})

            food_ids = sorted({item.menu_item_id for item in cart_items if item.menu_item_id})
            grocery_ids = sorted({item.grocery_product_id for item in cart_items if item.grocery_product_id})
            foods = {
                product.pk: product
                for product in MenuItem.objects.select_for_update().filter(pk__in=food_ids).order_by("pk")
            }
            groceries = {
                product.pk: product
                for product in GroceryProduct.objects.select_for_update().filter(pk__in=grocery_ids).order_by("pk")
            }
            chef_ids = sorted({
                product.chef_id
                for product in (*foods.values(), *groceries.values())
                if product.chef_id is not None
            })
            locked_chefs = {
                chef.pk: chef
                for chef in ChefProfile.objects.select_for_update().filter(pk__in=chef_ids).order_by("pk")
            }

            validated_lines = []
            chef_subtotals = defaultdict(lambda: Decimal("0.00"))
            chef_profiles = {}
            total = Decimal("0.00")
            grocery_quantities = defaultdict(int)

            for cart_item in cart_items:
                if cart_item.menu_item_id:
                    product = foods.get(cart_item.menu_item_id)
                    chef = locked_chefs.get(product.chef_id) if product else None
                    if (
                        product is None
                        or chef is None
                        or chef.approval_status != ChefProfile.ApprovalStatus.APPROVED
                        or _available_food(product.pk) is None
                    ):
                        raise serializers.ValidationError({"cart": f"{cart_item.menu_item.name} is no longer available. Update your cart."})
                    seller_name = chef.account.user.get_full_name().strip() or "Home Chef"
                    product_type = CheckoutOrderItem.ProductType.FOOD
                    unit_label = ""
                else:
                    product = groceries.get(cart_item.grocery_product_id)
                    if product is None or _available_grocery(product.pk) is None:
                        raise serializers.ValidationError({"cart": f"{cart_item.grocery_product.name} is no longer available. Update your cart."})
                    if cart_item.quantity > product.stock_quantity:
                        raise serializers.ValidationError({"cart": f"Only {product.stock_quantity} units of {product.name} remain. Update your cart."})
                    grocery_quantities[product.pk] += cart_item.quantity
                    if grocery_quantities[product.pk] > product.stock_quantity:
                        raise serializers.ValidationError({"cart": f"Only {product.stock_quantity} units of {product.name} remain. Update your cart."})
                    chef = locked_chefs.get(product.chef_id) if product.source_type == GroceryProduct.SourceType.CHEF else None
                    if product.source_type == GroceryProduct.SourceType.CHEF and (
                        chef is None or chef.approval_status != ChefProfile.ApprovalStatus.APPROVED
                    ):
                        raise serializers.ValidationError({"cart": f"{product.name} is no longer available. Update your cart."})
                    if chef:
                        chef_name = chef.account.user.get_full_name().strip() or "Home Chef"
                        seller_name = f"Sold by {chef_name}"
                    else:
                        seller_name = "Central Catalog"
                    product_type = CheckoutOrderItem.ProductType.GROCERY
                    unit_label = product.unit

                unit_price = product.price
                line_total = unit_price * cart_item.quantity
                total += line_total
                if chef:
                    chef_profiles[chef.pk] = chef
                    chef_subtotals[chef.pk] += line_total
                validated_lines.append({
                    "cart_item": cart_item,
                    "product": product,
                    "chef": chef,
                    "seller_name": seller_name,
                    "product_type": product_type,
                    "unit_label": unit_label,
                    "unit_price": unit_price,
                    "line_total": line_total,
                })

            order = CustomerOrder.objects.create(
                customer=customer,
                idempotency_key=idempotency_key,
                delivery_name=checkout.validated_data["delivery_name"],
                delivery_phone=checkout.validated_data["delivery_phone"],
                delivery_address=checkout.validated_data["delivery_address"],
                payment_method=CustomerOrder.PaymentMethod.CASH_ON_DELIVERY,
                total_amount=total,
            )
            chef_orders = {
                chef_id: ChefOrder.objects.create(
                    customer_order=order,
                    chef=chef_profiles[chef_id],
                    subtotal=chef_subtotals[chef_id],
                )
                for chef_id in sorted(chef_profiles)
            }
            ChefOrderStatusHistory.objects.bulk_create([
                ChefOrderStatusHistory(
                    chef_order=chef_order,
                    to_status=chef_order.status,
                    changed_by=request.user,
                )
                for chef_order in chef_orders.values()
            ])
            CheckoutOrderItem.objects.bulk_create([
                CheckoutOrderItem(
                    customer_order=order,
                    chef_order=chef_orders[line["chef"].pk] if line["chef"] else None,
                    menu_item=line["product"] if line["product_type"] == CheckoutOrderItem.ProductType.FOOD else None,
                    grocery_product=line["product"] if line["product_type"] == CheckoutOrderItem.ProductType.GROCERY else None,
                    product_type=line["product_type"],
                    product_name=line["product"].name,
                    seller_name=line["seller_name"],
                    unit_label=line["unit_label"],
                    unit_price=line["unit_price"],
                    quantity=line["cart_item"].quantity,
                    line_total=line["line_total"],
                )
                for line in validated_lines
            ])
            central_items = list(CheckoutOrderItem.objects.filter(
                customer_order=order,
                chef_order__isnull=True,
                product_type=CheckoutOrderItem.ProductType.GROCERY,
            ))
            CentralFulfillment.objects.bulk_create([
                CentralFulfillment(order_item=item) for item in central_items
            ])

            for product_id, quantity in grocery_quantities.items():
                product = groceries[product_id]
                product.stock_quantity -= quantity
                product.save(update_fields=("stock_quantity", "updated_at"))

            CartItem.objects.filter(cart=cart).delete()

        order = _order_queryset().get(pk=order.pk)
        return Response(CustomerOrderDetailSerializer(order).data, status=status.HTTP_201_CREATED)


class CustomerOrderListView(generics.ListAPIView):
    serializer_class = CustomerOrderListSerializer
    permission_classes = [IsAuthenticated, IsCustomer]

    def get_queryset(self):
        return _order_queryset().filter(customer=_customer_for_user(self.request.user)).order_by("-created_at", "-id")


class CustomerOrderDetailView(generics.RetrieveAPIView):
    serializer_class = CustomerOrderDetailSerializer
    permission_classes = [IsAuthenticated, IsCustomer]
    lookup_field = "order_number"
    lookup_url_kwarg = "order_number"

    def get_queryset(self):
        return _order_queryset().filter(customer=_customer_for_user(self.request.user))


class ChefCheckoutOrderListView(generics.ListAPIView):
    serializer_class = ChefCheckoutOrderSerializer
    permission_classes = [IsAuthenticated, IsApprovedChef]

    def get_queryset(self):
        return ChefOrder.objects.filter(chef=self.request.user.account_profile.chef).select_related(
            "customer_order",
        ).prefetch_related("items", "status_history").order_by("-customer_order__created_at", "-id")


class ChefCheckoutOrderDetailView(generics.RetrieveAPIView):
    serializer_class = ChefCheckoutOrderSerializer
    permission_classes = [IsAuthenticated, IsApprovedChef]

    def get_queryset(self):
        return ChefOrder.objects.filter(chef=self.request.user.account_profile.chef).select_related(
            "customer_order",
        ).prefetch_related("items", "status_history")


class ChefCheckoutOrderStatusView(APIView):
    permission_classes = [IsAuthenticated, IsApprovedChef]

    transitions = {
        ChefOrder.Status.NEW: (ChefOrder.Status.ACCEPTED, ChefOrder.Status.REJECTED, ChefOrder.Status.CANCELLED),
        ChefOrder.Status.ACCEPTED: (ChefOrder.Status.PREPARING, ChefOrder.Status.CANCELLED),
        ChefOrder.Status.PREPARING: (ChefOrder.Status.READY,),
        ChefOrder.Status.READY: (ChefOrder.Status.COMPLETED,),
        ChefOrder.Status.COMPLETED: (),
        ChefOrder.Status.REJECTED: (),
        ChefOrder.Status.CANCELLED: (),
    }

    def patch(self, request, pk):
        serializer = ChefCheckoutOrderStatusSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        new_status = serializer.validated_data["status"]
        reason = serializer.validated_data["reason"]
        with transaction.atomic():
            chef_order = get_object_or_404(
                ChefOrder.objects.select_for_update().filter(chef=request.user.account_profile.chef),
                pk=pk,
            )
            previous_status = chef_order.status
            if new_status not in self.transitions[previous_status]:
                raise serializers.ValidationError({"status": f"Cannot change status from {chef_order.status} to {new_status}."})
            if new_status in (ChefOrder.Status.CANCELLED, ChefOrder.Status.REJECTED):
                update_fields = ["status", "updated_at"]
                if chef_order.stock_restored_at is None:
                    order_items = list(
                        CheckoutOrderItem.objects.select_for_update()
                        .filter(chef_order=chef_order, grocery_product__isnull=False)
                        .order_by("grocery_product_id", "id")
                    )
                    product_quantities = defaultdict(int)
                    for item in order_items:
                        product_quantities[item.grocery_product_id] += item.quantity
                    locked_products = {
                        product.pk: product
                        for product in GroceryProduct.objects.select_for_update()
                        .filter(pk__in=product_quantities)
                        .order_by("pk")
                    }
                    for product_id, quantity in product_quantities.items():
                        product = locked_products.get(product_id)
                        if product is not None:
                            product.stock_quantity += quantity
                            product.save(update_fields=("stock_quantity", "updated_at"))
                    chef_order.stock_restored_at = timezone.now()
                    update_fields.append("stock_restored_at")
                chef_order.status = new_status
                chef_order.save(update_fields=update_fields)
            else:
                chef_order.status = new_status
                chef_order.save(update_fields=("status", "updated_at"))
            ChefOrderStatusHistory.objects.create(
                chef_order=chef_order,
                from_status=previous_status,
                to_status=new_status,
                reason=reason,
                changed_by=request.user,
            )
        chef_order = ChefOrder.objects.select_related("customer_order").prefetch_related("items", "status_history").get(pk=pk)
        return Response(ChefCheckoutOrderSerializer(chef_order).data)
