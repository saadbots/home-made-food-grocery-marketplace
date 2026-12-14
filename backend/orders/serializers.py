
from decimal import Decimal

from django.utils import timezone
from rest_framework import serializers
from .models import (
    AccountProfile, ChefProfile, CustomRequest, CustomerProfile, GroceryProduct,
    InventoryItem, MenuItem, Order, ProductImage,
)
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


class ApprovedChefDirectorySerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()

    class Meta:
        model = ChefProfile
        fields = ("id", "name")

    def get_name(self, obj):
        user = obj.account.user
        return user.get_full_name().strip() or user.username


class CustomerCustomRequestSerializer(serializers.ModelSerializer):
    chef_id = serializers.PrimaryKeyRelatedField(
        source="chef",
        queryset=ChefProfile.objects.filter(
            approval_status=ChefProfile.ApprovalStatus.APPROVED,
            account__role=AccountProfile.Role.CHEF,
        ),
        write_only=True,
    )
    chef_name = serializers.SerializerMethodField()

    class Meta:
        model = CustomRequest
        fields = (
            "id", "chef_id", "chef_name", "customer", "food_name", "details", "portions",
            "preferences", "instructions", "date", "status", "quote", "message",
            "preparation_details", "created_at", "updated_at",
        )
        read_only_fields = (
            "id", "chef_name", "customer", "status", "quote", "message",
            "preparation_details", "created_at", "updated_at",
        )

    def validate_food_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Enter the food you would like made.")
        return value

    def validate_details(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Describe the food you are requesting.")
        if len(value) > 5000:
            raise serializers.ValidationError("Keep the request description under 5000 characters.")
        return value

    def validate_portions(self, value):
        if value < 1 or value > 1000:
            raise serializers.ValidationError("Portions must be between 1 and 1000.")
        return value

    def validate(self, attrs):
        for field in ("preferences", "instructions"):
            if field in attrs:
                attrs[field] = attrs[field].strip()
                if len(attrs[field]) > 3000:
                    raise serializers.ValidationError({field: "Keep this field under 3000 characters."})
        return attrs

    def validate_date(self, value):
        if value is not None and value < timezone.localdate():
            raise serializers.ValidationError("Choose today or a future date.")
        return value

    def create(self, validated_data):
        user = self.context["request"].user
        customer_profile = user.account_profile.customer
        customer_name = user.get_full_name().strip() or user.username
        return CustomRequest.objects.create(
            **validated_data,
            customer_profile=customer_profile,
            customer=customer_name[:120],
            status=CustomRequest.Status.NEW,
        )

    def get_chef_name(self, obj):
        if obj.chef_id is None:
            return "Chef unavailable"
        user = obj.chef.account.user
        return user.get_full_name().strip() or user.username


class ChefCustomRequestSerializer(serializers.ModelSerializer):
    class Meta:
        model = CustomRequest
        fields = (
            "id", "customer", "food_name", "details", "portions", "preferences",
            "instructions", "date", "status", "quote", "message", "preparation_details",
            "created_at", "updated_at",
        )
        read_only_fields = (
            "id", "customer", "food_name", "details", "portions", "preferences",
            "instructions", "date", "created_at", "updated_at",
        )

    def validate_quote(self, value):
        if value is not None and value <= Decimal("0.00"):
            raise serializers.ValidationError("The proposed price must be greater than zero.")
        return value

    def validate_message(self, value):
        value = value.strip()
        if len(value) > 2000:
            raise serializers.ValidationError("Keep the message under 2000 characters.")
        return value

    def validate_preparation_details(self, value):
        value = value.strip()
        if len(value) > 5000:
            raise serializers.ValidationError("Keep preparation details under 5000 characters.")
        return value

    def validate(self, attrs):
        if "status" not in attrs:
            raise serializers.ValidationError({"status": "A status transition is required."})
        instance = self.instance
        target = attrs["status"]
        transitions = {
            CustomRequest.Status.NEW: (CustomRequest.Status.ACCEPTED, CustomRequest.Status.DECLINED),
            CustomRequest.Status.QUOTED: (CustomRequest.Status.ACCEPTED, CustomRequest.Status.DECLINED),
            CustomRequest.Status.ACCEPTED: (CustomRequest.Status.PREPARING,),
            CustomRequest.Status.PREPARING: (CustomRequest.Status.READY,),
            CustomRequest.Status.READY: (CustomRequest.Status.COMPLETED,),
            CustomRequest.Status.DECLINED: (),
            CustomRequest.Status.COMPLETED: (),
        }
        if instance is None or target not in transitions.get(instance.status, ()):
            raise serializers.ValidationError({"status": f"Cannot change status from {getattr(instance, 'status', 'new request')} to {target}."})

        if target == CustomRequest.Status.ACCEPTED:
            quote = attrs.get("quote", instance.quote)
            preparation = attrs.get("preparation_details", instance.preparation_details).strip()
            if quote is None or quote <= Decimal("0.00"):
                raise serializers.ValidationError({"quote": "A proposed price greater than zero is required to accept."})
            if not preparation:
                raise serializers.ValidationError({"preparation_details": "Preparation details are required to accept."})
            attrs["preparation_details"] = preparation
        elif target == CustomRequest.Status.DECLINED:
            reason = attrs.get("message", "").strip()
            if not reason:
                raise serializers.ValidationError({"message": "A reason is required when declining a request."})
            attrs["message"] = reason
        elif any(field in attrs for field in ("quote", "message", "preparation_details")):
            raise serializers.ValidationError("Response details can only be set when accepting or declining a request.")
        return attrs
