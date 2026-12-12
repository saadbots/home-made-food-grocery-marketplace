
from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    CustomRequestViewSet,
    ChefGroceryProductViewSet,
    InventoryItemViewSet,
    MenuItemViewSet,
    OrderListView,
    OrderDetailView,
    update_order_status,
)
from .grocery_views import ChefGroceryCategoryListView, ChefGroceryMarketplaceDetailView, ChefGroceryMarketplaceListView

router = DefaultRouter()
router.register("chef/foods", MenuItemViewSet, basename="chef-food")
router.register("chef/inventory", InventoryItemViewSet, basename="chef-inventory")
router.register("chef/custom-requests", CustomRequestViewSet, basename="chef-custom-request")
router.register("chef/grocery-products", ChefGroceryProductViewSet, basename="chef-grocery-product")

urlpatterns = [
    path("chef/grocery-marketplace/", ChefGroceryMarketplaceListView.as_view(), name="chef-grocery-marketplace-list"),
    path("chef/grocery-marketplace/categories/", ChefGroceryCategoryListView.as_view(), name="chef-grocery-marketplace-categories"),
    path("chef/grocery-marketplace/<int:pk>/", ChefGroceryMarketplaceDetailView.as_view(), name="chef-grocery-marketplace-detail"),
    path("chef/orders/", OrderListView.as_view(), name="order-list"),
    path("chef/orders/<int:pk>/", OrderDetailView.as_view(), name="order-detail"),
    path(
        "chef/orders/<int:pk>/status/",
        update_order_status,
        name="update-order-status",
    ),
] + router.urls
