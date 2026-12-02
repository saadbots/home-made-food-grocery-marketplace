
from rest_framework import serializers
from .models import CustomRequest, InventoryItem, MenuItem, Order


class OrderSerializer(serializers.ModelSerializer):
    class Meta:
        model = Order
        fields = "__all__"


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
            "created_at",
            "updated_at",
        )
        read_only_fields = ("created_at", "updated_at")

class InventoryItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = InventoryItem
        fields = "__all__"
        read_only_fields = ("created_at", "updated_at")


class CustomRequestSerializer(serializers.ModelSerializer):
    class Meta:
        model = CustomRequest
        fields = "__all__"
        read_only_fields = ("created_at", "updated_at")
