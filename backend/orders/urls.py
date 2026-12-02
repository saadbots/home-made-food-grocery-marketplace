
from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    CustomRequestViewSet,
    InventoryItemViewSet,
    MenuItemViewSet,
    OrderListView,
    OrderDetailView,
    update_order_status,
)

router = DefaultRouter()
router.register("chef/foods", MenuItemViewSet, basename="chef-food")
router.register("chef/inventory", InventoryItemViewSet, basename="chef-inventory")
router.register("chef/custom-requests", CustomRequestViewSet, basename="chef-custom-request")

urlpatterns = [
    path("chef/orders/", OrderListView.as_view(), name="order-list"),
    path("chef/orders/<int:pk>/", OrderDetailView.as_view(), name="order-detail"),
    path(
        "chef/orders/<int:pk>/status/",
        update_order_status,
        name="update-order-status",
    ),
] + router.urls
