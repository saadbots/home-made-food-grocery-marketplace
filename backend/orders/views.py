
from django.shortcuts import get_object_or_404
from rest_framework import generics, status, viewsets
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .models import CustomRequest, InventoryItem, MenuItem, Order
from .serializers import (
    CustomRequestSerializer,
    InventoryItemSerializer,
    MenuItemSerializer,
    OrderSerializer,
)


class OrderListView(generics.ListCreateAPIView):
    queryset = Order.objects.all().order_by("-created_at")
    serializer_class = OrderSerializer


class OrderDetailView(generics.RetrieveAPIView):
    queryset = Order.objects.all()
    serializer_class = OrderSerializer


class MenuItemViewSet(viewsets.ModelViewSet):
    queryset = MenuItem.objects.all()
    serializer_class = MenuItemSerializer


class InventoryItemViewSet(viewsets.ModelViewSet):
    queryset = InventoryItem.objects.all()
    serializer_class = InventoryItemSerializer


class CustomRequestViewSet(viewsets.ModelViewSet):
    queryset = CustomRequest.objects.all()
    serializer_class = CustomRequestSerializer



@api_view(["PATCH"])
def update_order_status(request, pk):
    order = get_object_or_404(Order, pk=pk)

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
