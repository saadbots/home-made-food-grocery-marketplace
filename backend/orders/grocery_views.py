from django.db.models import Avg, Count, Exists, OuterRef, Q
from django.shortcuts import get_object_or_404
from rest_framework import generics
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .grocery_serializers import CustomerGroceryProductSerializer, GroceryFilterSerializer
from .models import AccountProfile, ChefProfile, GroceryProduct, ProductImage
from .permissions import IsApprovedChef, IsCustomer


def marketplace_grocery_products():
    eligible_chef = Q(
        source_type=GroceryProduct.SourceType.CHEF,
        chef__isnull=False,
        chef__approval_status=ChefProfile.ApprovalStatus.APPROVED,
        chef__account__role=AccountProfile.Role.CHEF,
    )
    central = Q(source_type=GroceryProduct.SourceType.CENTRAL, chef__isnull=True)
    uploaded_images = ProductImage.objects.filter(grocery_product_id=OuterRef("pk"))
    return GroceryProduct.objects.filter(
        (central | eligible_chef),
        status=GroceryProduct.Status.PUBLISHED,
        is_available=True,
        stock_quantity__gt=0,
    ).select_related("chef__account__user").annotate(
        _has_uploaded_image=Exists(uploaded_images),
        _average_rating=Avg("checkout_items__product_review__rating"),
        _review_count=Count("checkout_items__product_review", distinct=True),
    )


def chef_browse_grocery_products(chef):
    return marketplace_grocery_products().exclude(
        Q(source_type=GroceryProduct.SourceType.CHEF, chef=chef)
    )


class GroceryListBaseView(generics.ListAPIView):
    serializer_class = CustomerGroceryProductSerializer

    def get_marketplace_queryset(self):
        return marketplace_grocery_products()

    def get_queryset(self):
        allowed = {"search", "category", "min_price", "max_price", "sort"}
        unknown = set(self.request.query_params.keys()) - allowed
        if unknown:
            raise ValidationError({"query": f"Unsupported filter parameter(s): {', '.join(sorted(unknown))}."})
        filters = GroceryFilterSerializer(data=self.request.query_params)
        filters.is_valid(raise_exception=True)
        params = filters.validated_data
        queryset = self.get_marketplace_queryset()
        if params.get("search"):
            term = params["search"]
            queryset = queryset.filter(Q(name__icontains=term) | Q(description__icontains=term))
        if params.get("category"):
            queryset = queryset.filter(category__iexact=params["category"])
        if params.get("min_price") is not None:
            queryset = queryset.filter(price__gte=params["min_price"])
        if params.get("max_price") is not None:
            queryset = queryset.filter(price__lte=params["max_price"])
        ordering = {
            "newest": ("-created_at", "-id"),
            "price_asc": ("price", "id"),
            "price_desc": ("-price", "-id"),
        }
        return queryset.order_by(*ordering[params["sort"]])


class CustomerGroceryListView(GroceryListBaseView):
    permission_classes = [IsAuthenticated, IsCustomer]

class ChefGroceryMarketplaceListView(GroceryListBaseView):
    permission_classes = [IsAuthenticated, IsApprovedChef]

    def get_marketplace_queryset(self):
        return chef_browse_grocery_products(self.request.user.account_profile.chef)


class CustomerGroceryCategoryListView(generics.GenericAPIView):
    permission_classes = [IsAuthenticated, IsCustomer]

    def get(self, request):
        categories = (
            marketplace_grocery_products()
            .exclude(category="")
            .values("category")
            .annotate(product_count=Count("id"))
            .order_by("category")
        )
        return Response([{"name": row["category"], "product_count": row["product_count"]} for row in categories])


class ChefGroceryCategoryListView(CustomerGroceryCategoryListView):
    permission_classes = [IsAuthenticated, IsApprovedChef]

    def get(self, request):
        categories = (
            chef_browse_grocery_products(request.user.account_profile.chef)
            .exclude(category="")
            .values("category")
            .annotate(product_count=Count("id"))
            .order_by("category")
        )
        return Response([{"name": row["category"], "product_count": row["product_count"]} for row in categories])


class CustomerGroceryDetailView(generics.RetrieveAPIView):
    serializer_class = CustomerGroceryProductSerializer
    permission_classes = [IsAuthenticated, IsCustomer]

    def get_object(self):
        return get_object_or_404(marketplace_grocery_products(), pk=self.kwargs["pk"])


class ChefGroceryMarketplaceDetailView(CustomerGroceryDetailView):
    permission_classes = [IsAuthenticated, IsApprovedChef]

    def get_object(self):
        return get_object_or_404(chef_browse_grocery_products(self.request.user.account_profile.chef), pk=self.kwargs["pk"])
