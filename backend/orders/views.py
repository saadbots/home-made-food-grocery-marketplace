
from django.shortcuts import get_object_or_404
from rest_framework import generics, status, viewsets
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated

from .models import CustomRequest, GroceryProduct, InventoryItem, MenuItem, Order
from .permissions import IsApprovedChef
from .serializers import (
    CustomRequestSerializer,
    InventoryItemSerializer,
    ChefGroceryProductSerializer,
    MenuItemSerializer,
    OrderSerializer,
)


class OrderListView(generics.ListCreateAPIView):
    serializer_class = OrderSerializer
    permission_classes = [IsAuthenticated, IsApprovedChef]

    def get_queryset(self):
        return Order.objects.filter(chef=self.request.user.account_profile.chef).order_by("-created_at")

    def perform_create(self, serializer):
        serializer.save(chef=self.request.user.account_profile.chef)


class OrderDetailView(generics.RetrieveAPIView):
    serializer_class = OrderSerializer
    permission_classes = [IsAuthenticated, IsApprovedChef]

    def get_queryset(self):
        return Order.objects.filter(chef=self.request.user.account_profile.chef)


class MenuItemViewSet(viewsets.ModelViewSet):
    serializer_class = MenuItemSerializer
    permission_classes = [IsAuthenticated, IsApprovedChef]

    def get_queryset(self):
        return MenuItem.objects.filter(chef=self.request.user.account_profile.chef)

    def perform_create(self, serializer):
        serializer.save(chef=self.request.user.account_profile.chef)


class InventoryItemViewSet(viewsets.ModelViewSet):
    serializer_class = InventoryItemSerializer
    permission_classes = [IsAuthenticated, IsApprovedChef]

    def get_queryset(self):
        return InventoryItem.objects.filter(chef=self.request.user.account_profile.chef)

    def perform_create(self, serializer):
        serializer.save(chef=self.request.user.account_profile.chef)


class CustomRequestViewSet(viewsets.ModelViewSet):
    serializer_class = CustomRequestSerializer
    permission_classes = [IsAuthenticated, IsApprovedChef]

    def get_queryset(self):
        return CustomRequest.objects.filter(chef=self.request.user.account_profile.chef)

    def perform_create(self, serializer):
        serializer.save(chef=self.request.user.account_profile.chef)


class ChefGroceryProductViewSet(viewsets.ModelViewSet):
    serializer_class = ChefGroceryProductSerializer
    permission_classes = [IsAuthenticated, IsApprovedChef]

    def get_queryset(self):
        return GroceryProduct.objects.filter(
            source_type=GroceryProduct.SourceType.CHEF,
            chef=self.request.user.account_profile.chef,
        )

    def perform_create(self, serializer):
        serializer.save(
            source_type=GroceryProduct.SourceType.CHEF,
            chef=self.request.user.account_profile.chef,
        )



@api_view(["PATCH"])
@permission_classes([IsAuthenticated, IsApprovedChef])
def update_order_status(request, pk):
    order = get_object_or_404(Order, pk=pk, chef=request.user.account_profile.chef)

    new_status = request.data.get("status")

    # Define which status changes are allowed.
    allowed_transitions = {
        Order.Status.NEW: [
            Order.Status.ACCEPTED,
            Order.Status.CANCELLED,
        ],
        Order.Status.ACCEPTED: [
            Order.Status.PREPARING,
            Order.Status.CANCELLED,
        ],
        Order.Status.PREPARING: [
            Order.Status.READY,
        ],
        Order.Status.READY: [
            Order.Status.COMPLETED,
        ],
        Order.Status.COMPLETED: [],
        Order.Status.CANCELLED: [],
    }

    # Reject unknown status values.
    if new_status not in Order.Status.values:
        return Response(
            {"error": "Invalid order status."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    # Reject transitions that are not allowed.
    allowed_next_statuses = allowed_transitions[order.status]

    if new_status not in allowed_next_statuses:
        return Response(
            {
                "error": (
                    f"Cannot change status from "
                    f"{order.status} to {new_status}."
                )
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    # Save the new status.
    order.status = new_status
    order.save(update_fields=["status"])

    return Response(OrderSerializer(order).data)
