
from django.db import transaction
from django.db.models import Exists, OuterRef
from django.http import Http404
from django.shortcuts import get_object_or_404
from rest_framework import generics, mixins, status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated

from .models import CustomRequest, GroceryProduct, InventoryItem, MenuItem, Order, ProductImage
from .product_image_api import ProductImageMutationMixin
from .product_images import product_image_response
from .permissions import IsApprovedChef, IsCustomer
from .serializers import (
    ChefCustomRequestSerializer,
    CustomerCustomRequestSerializer,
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


class MenuItemViewSet(ProductImageMutationMixin, viewsets.ModelViewSet):
    serializer_class = MenuItemSerializer
    permission_classes = [IsAuthenticated, IsApprovedChef]

    def get_queryset(self):
        images = ProductImage.objects.filter(menu_item_id=OuterRef("pk"))
        return MenuItem.objects.filter(chef=self.request.user.account_profile.chef).annotate(
            _has_uploaded_image=Exists(images)
        )

    @transaction.atomic
    def perform_create(self, serializer):
        self._save_listing_and_image(serializer, chef=self.request.user.account_profile.chef)

    @action(detail=True, methods=["get"], url_path="image")
    def image(self, request, pk=None):
        menu_item = self.get_object()
        try:
            product_image = menu_item.uploaded_image
        except ProductImage.DoesNotExist as error:
            raise Http404 from error
        return product_image_response(request, product_image, public=False)


class InventoryItemViewSet(viewsets.ModelViewSet):
    serializer_class = InventoryItemSerializer
    permission_classes = [IsAuthenticated, IsApprovedChef]

    def get_queryset(self):
        return InventoryItem.objects.filter(chef=self.request.user.account_profile.chef)

    def perform_create(self, serializer):
        serializer.save(chef=self.request.user.account_profile.chef)


class CustomRequestViewSet(viewsets.ModelViewSet):
    serializer_class = ChefCustomRequestSerializer
    permission_classes = [IsAuthenticated, IsApprovedChef]
    http_method_names = ["get", "patch", "head", "options"]

    def get_queryset(self):
        return CustomRequest.objects.filter(chef=self.request.user.account_profile.chef).select_related(
            "customer_profile__account__user",
        )

    def partial_update(self, request, *args, **kwargs):
        with transaction.atomic():
            instance = get_object_or_404(self.get_queryset().select_for_update(), pk=kwargs["pk"])
            serializer = self.get_serializer(instance, data=request.data, partial=True)
            serializer.is_valid(raise_exception=True)
            serializer.save()
        return Response(serializer.data)


class CustomerCustomRequestViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.RetrieveModelMixin,
    viewsets.GenericViewSet,
):
    serializer_class = CustomerCustomRequestSerializer
    permission_classes = [IsAuthenticated, IsCustomer]
    http_method_names = ["get", "post", "head", "options"]

    def get_queryset(self):
        return CustomRequest.objects.filter(
            customer_profile=self.request.user.account_profile.customer,
        ).select_related("chef__account__user")


class ChefGroceryProductViewSet(ProductImageMutationMixin, viewsets.ModelViewSet):
    serializer_class = ChefGroceryProductSerializer
    permission_classes = [IsAuthenticated, IsApprovedChef]

    def get_queryset(self):
        images = ProductImage.objects.filter(grocery_product_id=OuterRef("pk"))
        return GroceryProduct.objects.filter(
            source_type=GroceryProduct.SourceType.CHEF,
            chef=self.request.user.account_profile.chef,
        ).annotate(_has_uploaded_image=Exists(images))

    @transaction.atomic
    def perform_create(self, serializer):
        self._save_listing_and_image(
            serializer,
            source_type=GroceryProduct.SourceType.CHEF,
            chef=self.request.user.account_profile.chef,
        )

    @action(detail=True, methods=["get"], url_path="image")
    def image(self, request, pk=None):
        product = self.get_object()
        try:
            product_image = product.uploaded_image
        except ProductImage.DoesNotExist as error:
            raise Http404 from error
        return product_image_response(request, product_image, public=False)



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
