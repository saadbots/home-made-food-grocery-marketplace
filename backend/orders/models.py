
from django.db import models
from django.conf import settings
from django.core.validators import MinValueValidator
from django.db.models.functions import Length
from decimal import Decimal
from .validators import validate_public_http_image_url

PRODUCT_IMAGE_MAX_SIZE_BYTES = 5 * 1024 * 1024
PRODUCT_IMAGE_ALLOWED_CONTENT_TYPES = ("image/jpeg", "image/png", "image/webp")


class AccountProfile(models.Model):
    class Role(models.TextChoices):
        CUSTOMER = "customer", "Customer"
        CHEF = "chef", "Chef"

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="account_profile")
    role = models.CharField(max_length=20, choices=Role.choices)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.user_id} ({self.role})"


class CustomerProfile(models.Model):
    account = models.OneToOneField(AccountProfile, on_delete=models.CASCADE, related_name="customer")
    phone = models.CharField(max_length=30, blank=True)


class ChefProfile(models.Model):
    class ApprovalStatus(models.TextChoices):
        PENDING = "pending", "Pending"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"
        SUSPENDED = "suspended", "Suspended"

    account = models.OneToOneField(AccountProfile, on_delete=models.CASCADE, related_name="chef")
    approval_status = models.CharField(max_length=20, choices=ApprovalStatus.choices, default=ApprovalStatus.PENDING)
    approved_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="approved_chef_profiles")
    approved_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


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
    chef = models.ForeignKey(ChefProfile, null=True, blank=True, on_delete=models.PROTECT, related_name="orders")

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
    is_available = models.BooleanField(default=True)
    is_featured = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    chef = models.ForeignKey(ChefProfile, null=True, blank=True, on_delete=models.PROTECT, related_name="menu_items")

    class Meta:
        ordering = ["id"]

    def __str__(self):
        return self.name


class GroceryProduct(models.Model):
    class SourceType(models.TextChoices):
        CENTRAL = "central", "Central catalog"
        CHEF = "chef", "Chef listing"

    class Status(models.TextChoices):
        PUBLISHED = "Published", "Published"
        DRAFT = "Draft", "Draft"

    class Unit(models.TextChoices):
        KG = "kg", "Kilogram"
        GRAM = "gram", "Gram"
        LITRE = "litre", "Litre"
        ML = "ml", "Millilitre"
        PIECE = "piece", "Piece"
        PACKET = "packet", "Packet"
        DOZEN = "dozen", "Dozen"

    name = models.CharField(max_length=150)
    description = models.TextField(blank=True)
    category = models.CharField(max_length=80)
    price = models.DecimalField(max_digits=10, decimal_places=2, validators=[MinValueValidator(Decimal("0.00"))])
    unit = models.CharField(max_length=20, choices=Unit.choices)
    image_url = models.URLField(blank=True, validators=[validate_public_http_image_url])
    stock_quantity = models.PositiveIntegerField(default=0)
    is_available = models.BooleanField(default=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.DRAFT)
    is_featured = models.BooleanField(default=False)
    source_type = models.CharField(max_length=20, choices=SourceType.choices)
    chef = models.ForeignKey(ChefProfile, null=True, blank=True, on_delete=models.PROTECT, related_name="grocery_products")
    seed_key = models.CharField(max_length=60, unique=True, null=True, blank=True, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(source_type="central", chef__isnull=True)
                    | models.Q(source_type="chef", chef__isnull=False)
                ),
                name="grocery_source_owner_consistent",
            ),
            models.CheckConstraint(condition=models.Q(price__gte=0), name="grocery_price_nonnegative"),
        ]
        indexes = [models.Index(fields=("source_type", "status", "is_available"), name="grocery_public_listing_idx")]

    def __str__(self):
        return f"{self.name} ({self.get_source_type_display()})"


class ProductImage(models.Model):
    MAX_SIZE_BYTES = PRODUCT_IMAGE_MAX_SIZE_BYTES

    class ContentType(models.TextChoices):
        JPEG = "image/jpeg", "JPEG"
        PNG = "image/png", "PNG"
        WEBP = "image/webp", "WebP"

    menu_item = models.OneToOneField(
        MenuItem,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="uploaded_image",
    )
    grocery_product = models.OneToOneField(
        GroceryProduct,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="uploaded_image",
    )
    content_type = models.CharField(max_length=20, choices=ContentType.choices)
    byte_size = models.PositiveIntegerField()
    data = models.BinaryField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(menu_item__isnull=False, grocery_product__isnull=True)
                    | models.Q(menu_item__isnull=True, grocery_product__isnull=False)
                ),
                name="product_image_has_one_owner",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(byte_size__gt=0, byte_size__lte=PRODUCT_IMAGE_MAX_SIZE_BYTES)
                    & models.Q(byte_size=Length("data"))
                ),
                name="product_image_size_matches_data",
            ),
            models.CheckConstraint(
                condition=models.Q(content_type__in=PRODUCT_IMAGE_ALLOWED_CONTENT_TYPES),
                name="product_image_supported_mime",
            ),
        ]


class Cart(models.Model):
    customer = models.OneToOneField(
        CustomerProfile,
        on_delete=models.CASCADE,
        related_name="cart",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Cart for customer {self.customer_id}"


class CartItem(models.Model):
    cart = models.ForeignKey(Cart, on_delete=models.CASCADE, related_name="items")
    menu_item = models.ForeignKey(
        MenuItem,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="cart_items",
    )
    grocery_product = models.ForeignKey(
        GroceryProduct,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="cart_items",
    )
    quantity = models.PositiveIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(menu_item__isnull=False, grocery_product__isnull=True)
                    | models.Q(menu_item__isnull=True, grocery_product__isnull=False)
                ),
                name="cart_item_has_one_product",
            ),
            models.CheckConstraint(
                condition=models.Q(quantity__gte=1),
                name="cart_item_quantity_positive",
            ),
            models.UniqueConstraint(
                fields=("cart", "menu_item"),
                condition=models.Q(menu_item__isnull=False),
                name="cart_unique_food_item",
            ),
            models.UniqueConstraint(
                fields=("cart", "grocery_product"),
                condition=models.Q(grocery_product__isnull=False),
                name="cart_unique_grocery_item",
            ),
        ]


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
    chef = models.ForeignKey(ChefProfile, null=True, blank=True, on_delete=models.PROTECT, related_name="inventory_items")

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
    chef = models.ForeignKey(ChefProfile, null=True, blank=True, on_delete=models.PROTECT, related_name="custom_requests")

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.customer} - {self.status}"
