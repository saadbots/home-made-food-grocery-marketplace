from django.urls import path

from .marketplace_views import FoodCategoryListView, FoodDetailView, FoodListView
from .product_image_views import PublicFoodImageView

urlpatterns = [
    path("foods/", FoodListView.as_view(), name="v1-food-list"),
    path("foods/<int:pk>/image/", PublicFoodImageView.as_view(), name="v1-food-image"),
    path("foods/<int:pk>/", FoodDetailView.as_view(), name="v1-food-detail"),
    path("categories/", FoodCategoryListView.as_view(), name="v1-food-categories"),
]
