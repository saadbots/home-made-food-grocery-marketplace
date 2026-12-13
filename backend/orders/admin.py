from django.contrib import admin
from django.utils import timezone
from .models import (
    AccountProfile,
    CentralFulfillment,
    ChefProfile,
    CustomerProfile,
    CustomRequest,
    GroceryProduct,
    InventoryItem,
    MenuItem,
    Order,
)


@admin.register(AccountProfile)
class AccountProfileAdmin(admin.ModelAdmin):
    list_display = ("user", "role", "created_at")
    list_filter = ("role",)
    search_fields = ("user__email", "user__username")


@admin.register(CustomerProfile)
class CustomerProfileAdmin(admin.ModelAdmin):
    list_display = ("account", "phone")
    search_fields = ("account__user__email",)


@admin.register(ChefProfile)
class ChefProfileAdmin(admin.ModelAdmin):
    list_display = ("account", "approval_status", "approved_by", "approved_at")
    list_filter = ("approval_status",)
    search_fields = ("account__user__email",)
    readonly_fields = ("created_at",)

    def save_model(self, request, obj, form, change):
        if obj.approval_status == "approved" and obj.approved_by_id is None:
            obj.approved_by = request.user
            obj.approved_at = obj.approved_at or timezone.now()
        super().save_model(request, obj, form, change)


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = (
        "order_number",
        "customer_name",
        "food_name",
        "total_amount",
        "status",
        "pickup_time",
    )

    list_filter = ("status",)
    search_fields = ("order_number", "customer_name", "food_name")


@admin.register(MenuItem)
class MenuItemAdmin(admin.ModelAdmin):
    list_display = ("name", "category", "price", "status", "is_available", "is_featured", "updated_at")
    list_filter = ("status", "is_available", "is_featured", "category")
    search_fields = ("name", "category", "ingredients")


@admin.register(InventoryItem)
class InventoryItemAdmin(admin.ModelAdmin):
    list_display = ("name", "item_type", "quantity", "unit", "low_at")
    list_filter = ("item_type",)
    search_fields = ("name", "note")


@admin.register(CustomRequest)
class CustomRequestAdmin(admin.ModelAdmin):
    list_display = ("customer", "status", "date", "quote", "created_at")
    list_filter = ("status",)
    search_fields = ("customer", "details")


@admin.register(GroceryProduct)
class CentralGroceryProductAdmin(admin.ModelAdmin):
    list_display = ("name", "category", "price", "unit", "stock_quantity", "is_available", "status", "is_featured")
    list_filter = ("category", "is_available", "status", "is_featured")
    search_fields = ("name", "category", "description")
    exclude = ("source_type", "chef", "seed_key")

    def get_queryset(self, request):
        return super().get_queryset(request).filter(source_type=GroceryProduct.SourceType.CENTRAL)

    def save_model(self, request, obj, form, change):
        obj.source_type = GroceryProduct.SourceType.CENTRAL
        obj.chef = None
        super().save_model(request, obj, form, change)


@admin.register(CentralFulfillment)
class CentralFulfillmentAdmin(admin.ModelAdmin):
    list_display = (
        "order_number",
        "product_name",
        "quantity",
        "status",
        "assigned_to",
        "updated_at",
    )
    list_filter = ("status", "created_at")
    search_fields = (
        "order_item__customer_order__order_number",
        "order_item__product_name",
        "order_item__customer_order__delivery_name",
        "order_item__customer_order__delivery_phone",
    )
    readonly_fields = (
        "order_item",
        "order_number",
        "product_name",
        "quantity",
        "unit_price",
        "line_total",
        "delivery_name",
        "delivery_phone",
        "delivery_address",
        "created_at",
        "updated_at",
    )
    fields = (
        "order_item",
        "order_number",
        "product_name",
        "quantity",
        "unit_price",
        "line_total",
        "delivery_name",
        "delivery_phone",
        "delivery_address",
        "status",
        "assigned_to",
        "internal_notes",
        "created_at",
        "updated_at",
    )

    def get_queryset(self, request):
        return super().get_queryset(request).select_related(
            "order_item__customer_order",
            "assigned_to",
        )

    @admin.display(description="Order", ordering="order_item__customer_order__order_number")
    def order_number(self, obj):
        return obj.order_item.customer_order.order_number

    @admin.display(description="Product", ordering="order_item__product_name")
    def product_name(self, obj):
        return obj.order_item.product_name

    @admin.display(description="Quantity")
    def quantity(self, obj):
        return obj.order_item.quantity

    @admin.display(description="Unit price")
    def unit_price(self, obj):
        return obj.order_item.unit_price

    @admin.display(description="Line total")
    def line_total(self, obj):
        return obj.order_item.line_total

    @admin.display(description="Delivery name")
    def delivery_name(self, obj):
        return obj.order_item.customer_order.delivery_name

    @admin.display(description="Delivery phone")
    def delivery_phone(self, obj):
        return obj.order_item.customer_order.delivery_phone

    @admin.display(description="Delivery address")
    def delivery_address(self, obj):
        return obj.order_item.customer_order.delivery_address

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    def formfield_for_foreignkey(self, db_field, request, **kwargs):
        if db_field.name == "assigned_to":
            kwargs["queryset"] = db_field.remote_field.model.objects.filter(is_staff=True, is_active=True)
        return super().formfield_for_foreignkey(db_field, request, **kwargs)
