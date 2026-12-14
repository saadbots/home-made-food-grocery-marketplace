from django.urls import path

from .grocery_views import (
    CustomerGroceryCategoryListView,
    CustomerGroceryDetailView,
    CustomerGroceryListView,
)
from .product_image_views import PublicGroceryImageView
from .reviews_api import GroceryReviewListView

urlpatterns = [
    path("grocery-products/", CustomerGroceryListView.as_view(), name="v1-grocery-list"),
    path("grocery-products/<int:pk>/image/", PublicGroceryImageView.as_view(), name="v1-grocery-image"),
    path("grocery-products/<int:pk>/reviews/", GroceryReviewListView.as_view(), name="v1-grocery-reviews"),
    path("grocery-products/<int:pk>/", CustomerGroceryDetailView.as_view(), name="v1-grocery-detail"),
    path("grocery-categories/", CustomerGroceryCategoryListView.as_view(), name="v1-grocery-categories"),
]
