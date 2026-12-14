from rest_framework import serializers

from .image_urls import marketplace_image_url
from .models import GroceryProduct


class GroceryFilterSerializer(serializers.Serializer):
    search = serializers.CharField(required=False, allow_blank=True, max_length=100)
    category = serializers.CharField(required=False, allow_blank=True, max_length=80)
    min_price = serializers.DecimalField(required=False, max_digits=10, decimal_places=2, min_value=0)
    max_price = serializers.DecimalField(required=False, max_digits=10, decimal_places=2, min_value=0)
    sort = serializers.ChoiceField(required=False, choices=("newest", "price_asc", "price_desc"), default="newest")

    def validate(self, attrs):
        minimum = attrs.get("min_price")
        maximum = attrs.get("max_price")
        if minimum is not None and maximum is not None and minimum > maximum:
            raise serializers.ValidationError({"max_price": "Must be greater than or equal to min_price."})
        return attrs


class CustomerGroceryProductSerializer(serializers.ModelSerializer):
    source_label = serializers.SerializerMethodField()
    chef_name = serializers.SerializerMethodField()
    image_url = serializers.SerializerMethodField()
    rating = serializers.SerializerMethodField()
    review_count = serializers.SerializerMethodField()

    class Meta:
        model = GroceryProduct
        fields = (
            "id", "name", "description", "category", "price", "unit", "image_url",
            "stock_quantity", "is_available", "is_featured", "source_type", "source_label",
            "chef_name", "rating", "review_count", "created_at",
        )

    def get_source_label(self, obj):
        if obj.source_type == GroceryProduct.SourceType.CENTRAL:
            return "Central Catalog"
        return f"Sold by {self.get_chef_name(obj)}"

    def get_chef_name(self, obj):
        if obj.source_type != GroceryProduct.SourceType.CHEF or not obj.chef_id:
            return None
        user = obj.chef.account.user
        return user.get_full_name().strip() or "Home Chef"

    def get_image_url(self, obj):
        return marketplace_image_url(
            self, obj, lookup_field="grocery_product_id", url_name="v1-grocery-image"
        )

    def get_rating(self, obj):
        average = getattr(obj, "_average_rating", None)
        return round(float(average), 1) if average is not None else None

    def get_review_count(self, obj):
        return int(getattr(obj, "_review_count", 0) or 0)
