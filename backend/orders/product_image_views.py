from django.http import Http404
from django.shortcuts import get_object_or_404
from rest_framework.permissions import AllowAny
from rest_framework.views import APIView

from .grocery_views import marketplace_grocery_products
from .marketplace_views import available_foods
from .models import GroceryProduct, ProductImage
from .product_images import product_image_response


class PublicFoodImageView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, pk):
        food = get_object_or_404(available_foods(), pk=pk)
        try:
            product_image = food.uploaded_image
        except ProductImage.DoesNotExist as error:
            raise Http404 from error
        return product_image_response(request, product_image, public=True)


class PublicGroceryImageView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, pk):
        visible_products = marketplace_grocery_products().filter(
            source_type=GroceryProduct.SourceType.CHEF,
            chef__isnull=False,
        )
        product = get_object_or_404(visible_products, pk=pk)
        try:
            product_image = product.uploaded_image
        except ProductImage.DoesNotExist as error:
            raise Http404 from error
        return product_image_response(request, product_image, public=True)
