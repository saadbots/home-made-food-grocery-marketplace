
from rest_framework import serializers
from .models import CustomRequest, GroceryProduct, InventoryItem, MenuItem, Order, ProductImage
from .product_images import ProductImageUploadField
from .validators import validate_public_http_image_url


class OrderSerializer(serializers.ModelSerializer):
    class Meta:
        model = Order
        fields = "__all__"
        read_only_fields = ("chef",)


class ProductImageFieldsMixin:
    def validate(self, attrs):
        attrs = super().validate(attrs)
        if attrs.get("image") is not None and attrs.get("remove_image"):
            raise serializers.ValidationError({"image": "Choose an image to upload or remove the current image, not both."})
        if attrs.get("remove_image") and self.instance is None:
            raise serializers.ValidationError({"remove_image": "An image can only be removed from an existing listing."})
        return attrs

    def get_has_uploaded_image(self, obj):
        if hasattr(obj, "_has_uploaded_image"):
            return bool(obj._has_uploaded_image)
        return ProductImage.objects.filter(menu_item_id=obj.pk).exists()


class MenuItemSerializer(ProductImageFieldsMixin, serializers.ModelSerializer):
    image = ProductImageUploadField(write_only=True, required=False)
    remove_image = serializers.BooleanField(write_only=True, required=False, default=False)
    has_uploaded_image = serializers.SerializerMethodField()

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
            "image",
            "remove_image",
            "has_uploaded_image",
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


class ChefGroceryProductSerializer(ProductImageFieldsMixin, serializers.ModelSerializer):
    image = ProductImageUploadField(write_only=True, required=False)
    remove_image = serializers.BooleanField(write_only=True, required=False, default=False)
    has_uploaded_image = serializers.SerializerMethodField()

    class Meta:
        model = GroceryProduct
        fields = (
            "id", "name", "description", "category", "price", "unit", "image_url", "image",
            "remove_image", "has_uploaded_image",
            "stock_quantity", "is_available", "status", "is_featured", "created_at", "updated_at",
        )
        read_only_fields = ("id", "created_at", "updated_at")

    def validate_image_url(self, value):
        validate_public_http_image_url(value)
        return value

    def get_has_uploaded_image(self, obj):
        if hasattr(obj, "_has_uploaded_image"):
            return bool(obj._has_uploaded_image)
        return ProductImage.objects.filter(grocery_product_id=obj.pk).exists()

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
