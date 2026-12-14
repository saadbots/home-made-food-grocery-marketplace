
from django.db import models
from django.conf import settings
from django.core.validators import MinValueValidator
from django.db.models.functions import Length
from django.utils import timezone
from decimal import Decimal
import uuid
from .validators import validate_public_http_image_url

PRODUCT_IMAGE_MAX_SIZE_BYTES = 5 * 1024 * 1024
PRODUCT_IMAGE_ALLOWED_CONTENT_TYPES = ("image/jpeg", "image/png", "image/webp")
MEDICAL_REPORT_MAX_SIZE_BYTES = 10 * 1024 * 1024
MEDICAL_REPORT_ALLOWED_CONTENT_TYPES = ("application/pdf", "image/jpeg", "image/png", "image/webp")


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
    dietary_preferences = models.TextField(blank=True)
    dietary_restrictions = models.TextField(blank=True)
    allergies = models.TextField(blank=True)
    health_conditions = models.TextField(blank=True)
    health_goals = models.TextField(blank=True)


class MedicalReport(models.Model):
    """Private customer-owned report bytes, stored in PostgreSQL, never public media."""

    MAX_SIZE_BYTES = MEDICAL_REPORT_MAX_SIZE_BYTES
    ALLOWED_CONTENT_TYPES = MEDICAL_REPORT_ALLOWED_CONTENT_TYPES

    customer = models.ForeignKey(CustomerProfile, on_delete=models.CASCADE, related_name="medical_reports")
    original_name = models.CharField(max_length=180)
    content_type = models.CharField(max_length=30)
    byte_size = models.PositiveIntegerField()
    sha256 = models.CharField(max_length=64)
    data = models.BinaryField()
    uploaded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("-uploaded_at", "-id")
        constraints = [
            models.CheckConstraint(
                condition=models.Q(byte_size__gt=0, byte_size__lte=MEDICAL_REPORT_MAX_SIZE_BYTES)
                & models.Q(byte_size=Length("data")),
                name="medical_report_size_matches_data",
            ),
            models.CheckConstraint(
                condition=models.Q(content_type__in=MEDICAL_REPORT_ALLOWED_CONTENT_TYPES),
                name="medical_report_supported_type",
            ),
        ]

    def __str__(self):
        return f"Private report {self.pk} for customer {self.customer_id}"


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


def generate_customer_order_number():
    return f"HF{uuid.uuid4().hex[:16].upper()}"


class CustomerOrder(models.Model):
    class PaymentMethod(models.TextChoices):
        CASH_ON_DELIVERY = "cash_on_delivery", "Cash on Delivery"

    customer = models.ForeignKey(CustomerProfile, on_delete=models.PROTECT, related_name="orders")
    order_number = models.CharField(max_length=20, unique=True, default=generate_customer_order_number)
    idempotency_key = models.UUIDField()
    delivery_name = models.CharField(max_length=100)
    delivery_phone = models.CharField(max_length=30)
    delivery_address = models.CharField(max_length=500)
    payment_method = models.CharField(
        max_length=30,
        choices=PaymentMethod.choices,
        default=PaymentMethod.CASH_ON_DELIVERY,
    )
    total_amount = models.DecimalField(max_digits=12, decimal_places=2)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("customer", "idempotency_key"),
                name="customer_checkout_idempotency",
            ),
        ]
        indexes = [models.Index(fields=("customer", "-created_at"), name="customer_orders_created_idx")]

    def __str__(self):
        return self.order_number


class ChefOrder(models.Model):
    class Status(models.TextChoices):
        NEW = "New", "New"
        ACCEPTED = "Accepted", "Accepted"
        PREPARING = "Preparing", "Preparing"
        READY = "Ready for pickup", "Ready for pickup"
        COMPLETED = "Completed", "Completed"
        REJECTED = "Rejected", "Rejected"
        CANCELLED = "Cancelled", "Cancelled"

    customer_order = models.ForeignKey(CustomerOrder, on_delete=models.CASCADE, related_name="chef_orders")
    chef = models.ForeignKey(ChefProfile, on_delete=models.PROTECT, related_name="customer_orders")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.NEW)
    subtotal = models.DecimalField(max_digits=12, decimal_places=2)
    stock_restored_at = models.DateTimeField(null=True, blank=True, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=("customer_order", "chef"), name="customer_order_unique_chef"),
        ]
        indexes = [models.Index(fields=("chef", "status", "-created_at"), name="chef_orders_status_created_idx")]

    def __str__(self):
        return f"{self.customer_order.order_number} · chef {self.chef_id}"


class ChefOrderStatusHistory(models.Model):
    chef_order = models.ForeignKey(ChefOrder, on_delete=models.CASCADE, related_name="status_history")
    from_status = models.CharField(max_length=20, choices=ChefOrder.Status.choices, blank=True)
    to_status = models.CharField(max_length=20, choices=ChefOrder.Status.choices)
    reason = models.CharField(max_length=500, blank=True)
    is_baseline = models.BooleanField(default=False)
    changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="chef_order_status_changes",
    )
    created_at = models.DateTimeField(default=timezone.now, editable=False)

    class Meta:
        ordering = ("created_at", "id")
        indexes = [models.Index(fields=("chef_order", "created_at"), name="chef_order_history_time_idx")]

    def __str__(self):
        return f"{self.chef_order} · {self.to_status}"


class CheckoutOrderItem(models.Model):
    class ProductType(models.TextChoices):
        FOOD = "food", "Food"
        GROCERY = "grocery", "Grocery"

    customer_order = models.ForeignKey(CustomerOrder, on_delete=models.CASCADE, related_name="items")
    chef_order = models.ForeignKey(
        ChefOrder,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="items",
    )
    menu_item = models.ForeignKey(MenuItem, null=True, blank=True, on_delete=models.SET_NULL, related_name="checkout_items")
    grocery_product = models.ForeignKey(
        GroceryProduct,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="checkout_items",
    )
    product_type = models.CharField(max_length=10, choices=ProductType.choices)
    product_name = models.CharField(max_length=150)
    seller_name = models.CharField(max_length=150)
    unit_label = models.CharField(max_length=30, blank=True)
    unit_price = models.DecimalField(max_digits=10, decimal_places=2)
    quantity = models.PositiveIntegerField()
    line_total = models.DecimalField(max_digits=12, decimal_places=2)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(menu_item__isnull=False, grocery_product__isnull=True, product_type="food")
                    | models.Q(menu_item__isnull=True, grocery_product__isnull=False, product_type="grocery")
                    | models.Q(menu_item__isnull=True, grocery_product__isnull=True)
                ),
                name="checkout_item_product_ref_valid",
            ),
            models.CheckConstraint(condition=models.Q(quantity__gte=1), name="checkout_item_quantity_positive"),
            models.CheckConstraint(
                condition=models.Q(unit_price__gte=0, line_total__gte=0),
                name="checkout_item_prices_nonnegative",
            ),
        ]

    def __str__(self):
        return f"{self.product_name} × {self.quantity}"


class ProductReview(models.Model):
    order_item = models.OneToOneField(
        CheckoutOrderItem,
        on_delete=models.CASCADE,
        related_name="product_review",
    )
    rating = models.PositiveSmallIntegerField()
    comment = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-created_at", "-id")
        constraints = [
            models.CheckConstraint(
                condition=models.Q(rating__gte=1, rating__lte=5),
                name="product_review_rating_bounds",
            ),
        ]

    def __str__(self):
        return f"{self.order_item.product_name} · {self.rating}/5"


class CentralFulfillment(models.Model):
    """Staff-managed fulfillment record for one central catalog order line."""

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        PROCESSING = "processing", "Processing"
        FULFILLED = "fulfilled", "Fulfilled"

    order_item = models.OneToOneField(
        CheckoutOrderItem,
        on_delete=models.CASCADE,
        related_name="central_fulfillment",
    )
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    assigned_to = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="central_fulfillments",
    )
    internal_notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.order_item.customer_order.order_number} · {self.order_item.product_name}"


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
        PREPARING = "Preparing", "Preparing"
        READY = "Ready", "Ready"
        COMPLETED = "Completed", "Completed"

    customer = models.CharField(max_length=120)
    customer_profile = models.ForeignKey(
        CustomerProfile,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="custom_requests",
    )
    food_name = models.CharField(max_length=150, blank=True, default="")
    details = models.TextField()
    portions = models.PositiveSmallIntegerField(default=1)
    preferences = models.TextField(blank=True)
    instructions = models.TextField(blank=True)
    date = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.NEW)
    quote = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    message = models.TextField(blank=True)
    preparation_details = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    chef = models.ForeignKey(ChefProfile, null=True, blank=True, on_delete=models.PROTECT, related_name="custom_requests")

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(portions__gte=1, portions__lte=1000),
                name="custom_request_portions_bounds",
            ),
        ]

    def __str__(self):
        return f"{self.customer} - {self.status}"
