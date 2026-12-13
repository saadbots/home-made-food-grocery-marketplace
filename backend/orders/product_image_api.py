from django.db import transaction
from rest_framework.exceptions import ValidationError

from .models import GroceryProduct, MenuItem, ProductImage
from .product_images import ProductImageSizeLimitUploadHandler


class ProductImageMutationMixin:
    """Apply listing and image changes in one database transaction."""

    def initialize_request(self, request, *args, **kwargs):
        request.upload_handlers.insert(0, ProductImageSizeLimitUploadHandler(request))
        return super().initialize_request(request, *args, **kwargs)

    def _save_listing_and_image(self, serializer, **owner_fields):
        if getattr(self.request._request, "product_image_upload_too_large", False):
            raise ValidationError({"image": "Image uploads must be 5 MB or smaller."})

        image = serializer.validated_data.pop("image", None)
        remove_image = serializer.validated_data.pop("remove_image", False)
        instance = serializer.save(**owner_fields)
        if isinstance(instance, MenuItem):
            owner_lookup = {"menu_item": instance}
        elif isinstance(instance, GroceryProduct):
            owner_lookup = {"grocery_product": instance}
        else:  # Defensive guard against accidentally using this mixin on another endpoint.
            raise TypeError("ProductImageMutationMixin only supports food and grocery listings.")

        if image is not None:
            ProductImage.objects.update_or_create(
                **owner_lookup,
                defaults={
                    "data": image.data,
                    "content_type": image.content_type,
                    "byte_size": image.byte_size,
                },
            )
            instance._has_uploaded_image = True
        elif remove_image:
            ProductImage.objects.filter(**owner_lookup).delete()
            instance._has_uploaded_image = False
        return instance

    @transaction.atomic
    def perform_update(self, serializer):
        self._save_listing_and_image(serializer)
