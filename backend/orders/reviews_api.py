from django.core.exceptions import ObjectDoesNotExist
from django.db import transaction
from django.db.models import Avg, Q
from django.shortcuts import get_object_or_404
from rest_framework import generics, serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .grocery_views import marketplace_grocery_products
from .marketplace_views import available_foods
from .models import (
    ChefOrder,
    CheckoutOrderItem,
    CentralFulfillment,
    ProductReview,
)
from .permissions import IsApprovedChef, IsCustomer


def review_is_eligible(order_item):
    if order_item.chef_order_id:
        return order_item.chef_order.status == ChefOrder.Status.COMPLETED
    if order_item.product_type == CheckoutOrderItem.ProductType.GROCERY:
        try:
            return order_item.central_fulfillment.status == CentralFulfillment.Status.FULFILLED
        except ObjectDoesNotExist:
            return False
    return False


class ProductReviewSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source="order_item.product_name", read_only=True)
    product_type = serializers.CharField(source="order_item.product_type", read_only=True)
    reviewer_name = serializers.SerializerMethodField()

    class Meta:
        model = ProductReview
        fields = ("id", "rating", "comment", "product_name", "product_type", "reviewer_name", "created_at")

    def get_reviewer_name(self, obj):
        user = obj.order_item.customer_order.customer.account.user
        return user.get_full_name().strip() or "Customer"


class CustomerReviewCreateSerializer(serializers.Serializer):
    order_item_id = serializers.IntegerField(min_value=1)
    rating = serializers.IntegerField(min_value=1, max_value=5)
    comment = serializers.CharField(required=False, allow_blank=True, max_length=2000, trim_whitespace=True)

    def validate_comment(self, value):
        return value.strip()


class CustomerReviewListCreateView(APIView):
    permission_classes = [IsAuthenticated, IsCustomer]

    def get(self, request):
        reviews = ProductReview.objects.filter(
            order_item__customer_order__customer=request.user.account_profile.customer,
        ).select_related("order_item__customer_order__customer__account__user")
        return Response(ProductReviewSerializer(reviews, many=True).data)

    def post(self, request):
        serializer = CustomerReviewCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        customer = request.user.account_profile.customer
        with transaction.atomic():
            item = get_object_or_404(
                CheckoutOrderItem.objects.select_for_update(of=("self",)).select_related(
                    "customer_order__customer",
                    "chef_order",
                ).filter(customer_order__customer=customer),
                pk=serializer.validated_data["order_item_id"],
            )
            if ProductReview.objects.filter(order_item=item).exists():
                raise serializers.ValidationError({"order_item_id": "This order item already has a review."})
            if not review_is_eligible(item):
                raise serializers.ValidationError({"order_item_id": "You can review this item after it is completed or fulfilled."})
            review = ProductReview.objects.create(
                order_item=item,
                rating=serializer.validated_data["rating"],
                comment=serializer.validated_data.get("comment", ""),
            )
        review = ProductReview.objects.select_related("order_item__customer_order__customer__account__user").get(pk=review.pk)
        return Response(ProductReviewSerializer(review).data, status=status.HTTP_201_CREATED)


class ChefReviewListView(generics.ListAPIView):
    serializer_class = ProductReviewSerializer
    permission_classes = [IsAuthenticated, IsApprovedChef]

    def get_queryset(self):
        chef = self.request.user.account_profile.chef
        return ProductReview.objects.filter(
            order_item__chef_order__chef=chef,
            order_item__chef_order__status=ChefOrder.Status.COMPLETED,
        ).select_related("order_item__customer_order__customer__account__user").order_by("-created_at", "-id")

class FoodReviewListView(generics.ListAPIView):
    serializer_class = ProductReviewSerializer
    permission_classes = [IsAuthenticated, IsCustomer]

    def get_queryset(self):
        product = get_object_or_404(available_foods(), pk=self.kwargs["pk"])
        return ProductReview.objects.filter(
            order_item__menu_item=product,
            order_item__chef_order__status=ChefOrder.Status.COMPLETED,
        ).select_related("order_item__customer_order__customer__account__user").order_by("-created_at", "-id")


class GroceryReviewListView(generics.ListAPIView):
    serializer_class = ProductReviewSerializer
    permission_classes = [IsAuthenticated, IsCustomer]

    def get_queryset(self):
        product = get_object_or_404(marketplace_grocery_products(), pk=self.kwargs["pk"])
        return ProductReview.objects.filter(
            order_item__grocery_product=product,
        ).filter(
            Q(order_item__chef_order__status=ChefOrder.Status.COMPLETED)
            | Q(
                order_item__chef_order__isnull=True,
                order_item__central_fulfillment__status=CentralFulfillment.Status.FULFILLED,
            )
        ).select_related("order_item__customer_order__customer__account__user").order_by("-created_at", "-id")
