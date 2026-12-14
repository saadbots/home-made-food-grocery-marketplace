from django.urls import path

from .marketplace_views import ApprovedChefDirectoryView, FoodCategoryListView, FoodDetailView, FoodListView
from .product_image_views import PublicFoodImageView
from .reviews_api import FoodReviewListView

urlpatterns = [
    path("chefs/", ApprovedChefDirectoryView.as_view(), name="v1-approved-chefs"),
    path("foods/", FoodListView.as_view(), name="v1-food-list"),
    path("foods/<int:pk>/image/", PublicFoodImageView.as_view(), name="v1-food-image"),
    path("foods/<int:pk>/reviews/", FoodReviewListView.as_view(), name="v1-food-reviews"),
    path("foods/<int:pk>/", FoodDetailView.as_view(), name="v1-food-detail"),
    path("categories/", FoodCategoryListView.as_view(), name="v1-food-categories"),
]
