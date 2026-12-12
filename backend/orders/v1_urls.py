from django.urls import path

from .marketplace_views import FoodCategoryListView, FoodDetailView, FoodListView

urlpatterns = [
    path("foods/", FoodListView.as_view(), name="v1-food-list"),
    path("foods/<int:pk>/", FoodDetailView.as_view(), name="v1-food-detail"),
    path("categories/", FoodCategoryListView.as_view(), name="v1-food-categories"),
]
