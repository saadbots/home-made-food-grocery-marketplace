from django.db.models import Avg, Count, Exists, OuterRef, Q
from django.shortcuts import get_object_or_404
from rest_framework import generics
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.exceptions import ValidationError

from .marketplace_serializers import CustomerFoodSerializer, FoodFilterSerializer
from .models import AccountProfile, ChefProfile, MenuItem, ProductImage
from .permissions import IsCustomer
from .serializers import ApprovedChefDirectorySerializer


def available_foods():
    uploaded_images = ProductImage.objects.filter(menu_item_id=OuterRef("pk"))
    return MenuItem.objects.filter(
        status=MenuItem.Status.PUBLISHED,
        is_available=True,
        chef__approval_status=ChefProfile.ApprovalStatus.APPROVED,
        chef__account__role=AccountProfile.Role.CHEF,
    ).select_related("chef__account__user").annotate(
        _has_uploaded_image=Exists(uploaded_images),
        _average_rating=Avg("checkout_items__product_review__rating"),
        _review_count=Count("checkout_items__product_review", distinct=True),
    )


class FoodListView(generics.ListAPIView):
    serializer_class = CustomerFoodSerializer
    permission_classes = [IsAuthenticated, IsCustomer]

    def get_queryset(self):
        allowed = {"search", "category", "min_price", "max_price", "sort", "featured"}
        unknown = set(self.request.query_params.keys()) - allowed
        if unknown:
            raise ValidationError({"query": f"Unsupported filter parameter(s): {', '.join(sorted(unknown))}."})
        filters = FoodFilterSerializer(data=self.request.query_params)
        filters.is_valid(raise_exception=True)
        params = filters.validated_data
        queryset = available_foods()
        if params.get("search"):
            term = params["search"]
            queryset = queryset.filter(Q(name__icontains=term) | Q(description__icontains=term))
        if params.get("category"):
            queryset = queryset.filter(category__iexact=params["category"])
        if params.get("min_price") is not None:
            queryset = queryset.filter(price__gte=params["min_price"])
        if params.get("max_price") is not None:
            queryset = queryset.filter(price__lte=params["max_price"])
        if "featured" in self.request.query_params:
            queryset = queryset.filter(is_featured=params["featured"])
        ordering = {
            "newest": ("-created_at", "-id"),
            "price_asc": ("price", "id"),
            "price_desc": ("-price", "-id"),
        }
        return queryset.order_by(*ordering[params["sort"]])


class FoodCategoryListView(generics.GenericAPIView):
    permission_classes = [IsAuthenticated, IsCustomer]

    def get(self, request):
        categories = (
            available_foods()
            .exclude(category="")
            .values("category")
            .annotate(food_count=Count("id"))
            .order_by("category")
        )
        return Response([{"name": row["category"], "food_count": row["food_count"]} for row in categories])


class FoodDetailView(generics.RetrieveAPIView):
    serializer_class = CustomerFoodSerializer
    permission_classes = [IsAuthenticated, IsCustomer]

    def get_object(self):
        return get_object_or_404(available_foods(), pk=self.kwargs["pk"])


class ApprovedChefDirectoryView(generics.ListAPIView):
    serializer_class = ApprovedChefDirectorySerializer
    permission_classes = [IsAuthenticated, IsCustomer]

    def get_queryset(self):
        return ChefProfile.objects.filter(
            approval_status=ChefProfile.ApprovalStatus.APPROVED,
            account__role=AccountProfile.Role.CHEF,
        ).select_related("account__user").order_by("account__user__first_name", "id")
