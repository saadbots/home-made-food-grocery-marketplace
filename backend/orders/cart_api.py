from decimal import Decimal

from django.db import transaction
from django.core.exceptions import ObjectDoesNotExist
from django.shortcuts import get_object_or_404
from rest_framework import serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .grocery_serializers import CustomerGroceryProductSerializer
from .grocery_views import marketplace_grocery_products
from .marketplace_serializers import CustomerFoodSerializer
from .marketplace_views import available_foods
from .models import Cart, CartItem, GroceryProduct, MenuItem
from .permissions import IsCustomer


class AddCartItemSerializer(serializers.Serializer):
    product_type = serializers.ChoiceField(choices=("food", "grocery"))
    product_id = serializers.IntegerField(min_value=1)
    quantity = serializers.IntegerField(min_value=1, max_value=1000, default=1)


class CartQuantitySerializer(serializers.Serializer):
    quantity = serializers.IntegerField(min_value=1, max_value=1000)


def _available_product(product_type, product_id):
    if product_type == "food":
        return available_foods().filter(pk=product_id).first()
    return marketplace_grocery_products().filter(pk=product_id).first()


def _customer_profile_for_user(user):
    try:
        return user.account_profile.customer
    except ObjectDoesNotExist as error:
        raise PermissionDenied("A Customer profile is required to use the cart.") from error


def _cart_for_user(user, *, lock=False):
    customer = _customer_profile_for_user(user)
    cart, _ = Cart.objects.get_or_create(customer=customer)
    if lock:
        cart = Cart.objects.select_for_update().get(pk=cart.pk)
    return cart


class CartItemSerializer(serializers.ModelSerializer):
    product_type = serializers.SerializerMethodField()
    product_id = serializers.SerializerMethodField()
    name = serializers.SerializerMethodField()
    image_url = serializers.SerializerMethodField()
    seller_name = serializers.SerializerMethodField()
    unit = serializers.SerializerMethodField()
    unit_price = serializers.SerializerMethodField()
    subtotal = serializers.SerializerMethodField()
    available = serializers.SerializerMethodField()
    availability_message = serializers.SerializerMethodField()
    stock_quantity = serializers.SerializerMethodField()

    class Meta:
        model = CartItem
        fields = (
            "id", "product_type", "product_id", "name", "image_url", "seller_name", "unit",
            "unit_price", "quantity", "subtotal", "available", "availability_message", "stock_quantity",
        )

    def _product(self, obj):
        return obj.menu_item if obj.menu_item_id else obj.grocery_product

    def get_product_type(self, obj):
        return "food" if obj.menu_item_id else "grocery"

    def get_product_id(self, obj):
        return obj.menu_item_id or obj.grocery_product_id

    def get_name(self, obj):
        return self._product(obj).name

    def _is_available(self, obj):
        return _available_product(self.get_product_type(obj), self.get_product_id(obj)) is not None

    def get_available(self, obj):
        return self._is_available(obj)

    def get_availability_message(self, obj):
        if not self._is_available(obj):
            return "This item is no longer available. Remove it from your cart."
        if obj.grocery_product_id and obj.quantity > obj.grocery_product.stock_quantity:
            return f"Only {obj.grocery_product.stock_quantity} units are now in stock. Reduce the quantity or remove this item."
        return None

    def get_image_url(self, obj):
        if not self._is_available(obj):
            return None
        product = self._product(obj)
        if obj.menu_item_id:
            return CustomerFoodSerializer(product, context=self.context).data["image_url"]
        return CustomerGroceryProductSerializer(product, context=self.context).data["image_url"]

    def get_seller_name(self, obj):
        product = self._product(obj)
        if obj.menu_item_id:
            if product.chef_id is None:
                return "Home Chef"
            user = product.chef.account.user
            return user.get_full_name().strip() or "Home Chef"
        if product.source_type == GroceryProduct.SourceType.CENTRAL:
            return "Central Catalog"
        user = product.chef.account.user
        return f"Sold by {user.get_full_name().strip() or 'Home Chef'}"

    def get_unit(self, obj):
        return obj.grocery_product.unit if obj.grocery_product_id else None

    def get_unit_price(self, obj):
        return format(self._product(obj).price, ".2f")

    def get_subtotal(self, obj):
        return format(self._product(obj).price * obj.quantity, ".2f")

    def get_stock_quantity(self, obj):
        return obj.grocery_product.stock_quantity if obj.grocery_product_id else None


class CartSerializer(serializers.ModelSerializer):
    items = serializers.SerializerMethodField()
    item_count = serializers.SerializerMethodField()
    subtotal = serializers.SerializerMethodField()

    class Meta:
        model = Cart
        fields = ("id", "items", "item_count", "subtotal", "updated_at")

    def get_items(self, obj):
        items = obj.items.select_related(
            "menu_item__chef__account__user",
            "grocery_product__chef__account__user",
        ).order_by("created_at", "id")
        return CartItemSerializer(items, many=True, context=self.context).data

    def get_item_count(self, obj):
        return sum(item.quantity for item in obj.items.all())

    def get_subtotal(self, obj):
        total = Decimal("0.00")
        for item in obj.items.select_related("menu_item", "grocery_product"):
            total += (item.menu_item.price if item.menu_item_id else item.grocery_product.price) * item.quantity
        return format(total, ".2f")


def _cart_response(request, cart, *, response_status=status.HTTP_200_OK):
    return Response(CartSerializer(cart, context={"request": request}).data, status=response_status)


class CustomerCartView(APIView):
    permission_classes = [IsAuthenticated, IsCustomer]

    def get(self, request):
        cart = _cart_for_user(request.user)
        return _cart_response(request, cart)


class CustomerCartAddItemView(APIView):
    permission_classes = [IsAuthenticated, IsCustomer]

    def post(self, request):
        command = AddCartItemSerializer(data=request.data)
        command.is_valid(raise_exception=True)
        values = command.validated_data
        product_type = values["product_type"]
        product_id = values["product_id"]
        quantity = values["quantity"]

        with transaction.atomic():
            cart = _cart_for_user(request.user, lock=True)
            model = MenuItem if product_type == "food" else GroceryProduct
            product = model.objects.select_for_update().filter(pk=product_id).first()
            if product is None or _available_product(product_type, product_id) is None:
                raise serializers.ValidationError({"product_id": "This product is unavailable or cannot be added to the cart."})

            item_lookup = {"cart": cart, "menu_item" if product_type == "food" else "grocery_product": product}
            item = CartItem.objects.select_for_update().filter(**item_lookup).first()
            new_quantity = quantity + (item.quantity if item else 0)
            if product_type == "grocery" and new_quantity > product.stock_quantity:
                raise serializers.ValidationError({"quantity": f"Only {product.stock_quantity} units are currently in stock."})
            if item:
                item.quantity = new_quantity
                item.save(update_fields=("quantity", "updated_at"))
            else:
                CartItem.objects.create(**item_lookup, quantity=new_quantity)

        cart.refresh_from_db()
        return _cart_response(request, cart, response_status=status.HTTP_201_CREATED)


class CustomerCartItemView(APIView):
    permission_classes = [IsAuthenticated, IsCustomer]

    def get_item(self, request, pk, *, lock=False):
        queryset = CartItem.objects.filter(cart__customer=_customer_profile_for_user(request.user))
        if lock:
            queryset = queryset.select_for_update()
        return get_object_or_404(queryset, pk=pk)

    def patch(self, request, pk):
        command = CartQuantitySerializer(data=request.data)
        command.is_valid(raise_exception=True)
        quantity = command.validated_data["quantity"]
        with transaction.atomic():
            item = self.get_item(request, pk, lock=True)
            product_type = "food" if item.menu_item_id else "grocery"
            product_id = item.menu_item_id or item.grocery_product_id
            product = _available_product(product_type, product_id)
            if product is None:
                raise serializers.ValidationError({"product": "This item is no longer available. Remove it from your cart."})
            if product_type == "grocery" and quantity > product.stock_quantity:
                raise serializers.ValidationError({"quantity": f"Only {product.stock_quantity} units are currently in stock."})
            item.quantity = quantity
            item.save(update_fields=("quantity", "updated_at"))
            cart = item.cart
        cart.refresh_from_db()
        return _cart_response(request, cart)

    def delete(self, request, pk):
        item = self.get_item(request, pk)
        item.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
