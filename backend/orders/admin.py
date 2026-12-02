from django.contrib import admin
from .models import CustomRequest, InventoryItem, MenuItem, Order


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
    list_display = ("name", "category", "price", "status", "updated_at")
    list_filter = ("status", "category")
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
