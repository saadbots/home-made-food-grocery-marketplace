
from django.db import models


class Order(models.Model):

    class Status(models.TextChoices):
        NEW = "New", "New"
        ACCEPTED = "Accepted", "Accepted"
        PREPARING = "Preparing", "Preparing"
        READY = "Ready for pickup", "Ready for pickup"
        COMPLETED = "Completed", "Completed"
        CANCELLED = "Cancelled", "Cancelled"

    order_number = models.CharField(max_length=20, unique=True)
    customer_name = models.CharField(max_length=100)
    food_name = models.CharField(max_length=150)
    quantity = models.PositiveIntegerField(default=1)
    pickup_time = models.DateTimeField()
    total_amount = models.DecimalField(max_digits=10, decimal_places=2)

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.NEW,
    )

    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.order_number} - {self.customer_name}"


class MenuItem(models.Model):
    class Status(models.TextChoices):
        PUBLISHED = "Published", "Published"
        DRAFT = "Draft", "Draft"

    name = models.CharField(max_length=150)
    category = models.CharField(max_length=80)
    price = models.DecimalField(max_digits=10, decimal_places=2)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PUBLISHED)
    description = models.TextField(blank=True)
    ingredients = models.TextField(blank=True)
    allergens = models.TextField(blank=True)
    image_url = models.URLField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["id"]

    def __str__(self):
        return self.name


class InventoryItem(models.Model):
    class ItemType(models.TextChoices):
        CAPACITY = "capacity", "Meal capacity"
        INGREDIENT = "ingredient", "Ingredient"

    name = models.CharField(max_length=150)
    note = models.CharField(max_length=160, blank=True)
    quantity = models.PositiveIntegerField(default=0)
    unit = models.CharField(max_length=50, default="units on hand")
    low_at = models.PositiveIntegerField(default=0)
    item_type = models.CharField(max_length=20, choices=ItemType.choices, default=ItemType.INGREDIENT)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["id"]

    def __str__(self):
        return self.name


class CustomRequest(models.Model):
    class Status(models.TextChoices):
        NEW = "New", "New"
        QUOTED = "Quoted", "Quoted"
        ACCEPTED = "Accepted", "Accepted"
        DECLINED = "Declined", "Declined"
        COMPLETED = "Completed", "Completed"

    customer = models.CharField(max_length=120)
    details = models.TextField()
    date = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.NEW)
    quote = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    message = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.customer} - {self.status}"
