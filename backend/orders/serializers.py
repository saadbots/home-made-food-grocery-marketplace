
from rest_framework import serializers
from .models import CustomRequest, GroceryProduct, InventoryItem, MenuItem, Order
from .validators import validate_public_http_image_url


class OrderSerializer(serializers.ModelSerializer):
    class Meta:
        model = Order
        fields = "__all__"
        read_only_fields = ("chef",)


class MenuItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = MenuItem
        fields = (
            "id",
            "name",
            "category",
            "price",
            "status",
            "description",
            "ingredients",
            "allergens",
            "image_url",
            "is_available",
            "is_featured",
            "chef",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("created_at", "updated_at", "chef")

    def validate_image_url(self, value):
        validate_public_http_image_url(value)
        return value


class ChefGroceryProductSerializer(serializers.ModelSerializer):
    class Meta:
        model = GroceryProduct
        fields = (
            "id", "name", "description", "category", "price", "unit", "image_url",
            "stock_quantity", "is_available", "status", "is_featured", "created_at", "updated_at",
        )
        read_only_fields = ("id", "created_at", "updated_at")

    def validate_image_url(self, value):
        validate_public_http_image_url(value)
        return value

class InventoryItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = InventoryItem
        fields = "__all__"
        read_only_fields = ("created_at", "updated_at", "chef")


class CustomRequestSerializer(serializers.ModelSerializer):
    class Meta:
        model = CustomRequest
        fields = "__all__"
        read_only_fields = ("created_at", "updated_at", "chef")
