from django.urls import path

from .grocery_views import (
    CustomerGroceryCategoryListView,
    CustomerGroceryDetailView,
    CustomerGroceryListView,
)
from .product_image_views import PublicGroceryImageView

urlpatterns = [
    path("grocery-products/", CustomerGroceryListView.as_view(), name="v1-grocery-list"),
    path("grocery-products/<int:pk>/image/", PublicGroceryImageView.as_view(), name="v1-grocery-image"),
    path("grocery-products/<int:pk>/", CustomerGroceryDetailView.as_view(), name="v1-grocery-detail"),
    path("grocery-categories/", CustomerGroceryCategoryListView.as_view(), name="v1-grocery-categories"),
]
