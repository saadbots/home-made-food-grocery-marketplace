from io import BytesIO

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from PIL import Image
from rest_framework.test import APIClient

from .models import AccountProfile, ChefProfile, GroceryProduct, MenuItem, ProductImage
from .product_images import MAX_PRODUCT_IMAGE_BYTES


def image_bytes(image_format):
    output = BytesIO()
    Image.new("RGB", (12, 10), (55, 120, 72)).save(output, format=image_format)
    return output.getvalue()


class ProductImageApiTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.customer = User.objects.create_user(username="image-customer", password="safe-pass-2026")
        AccountProfile.objects.create(user=cls.customer, role=AccountProfile.Role.CUSTOMER)
        cls.chef_user = User.objects.create_user(username="image-chef", password="safe-pass-2026")
        cls.chef_account = AccountProfile.objects.create(user=cls.chef_user, role=AccountProfile.Role.CHEF)
        cls.chef = ChefProfile.objects.create(account=cls.chef_account, approval_status=ChefProfile.ApprovalStatus.APPROVED)
        cls.other_user = User.objects.create_user(username="other-image-chef", password="safe-pass-2026")
        cls.other_account = AccountProfile.objects.create(user=cls.other_user, role=AccountProfile.Role.CHEF)
        cls.other_chef = ChefProfile.objects.create(account=cls.other_account, approval_status=ChefProfile.ApprovalStatus.APPROVED)
        cls.pending_user = User.objects.create_user(username="pending-image-chef", password="safe-pass-2026")
        cls.pending_account = AccountProfile.objects.create(user=cls.pending_user, role=AccountProfile.Role.CHEF)
        ChefProfile.objects.create(account=cls.pending_account, approval_status=ChefProfile.ApprovalStatus.PENDING)

        cls.food = MenuItem.objects.create(
            name="Published meal", category="Meals", price="8.00", status=MenuItem.Status.PUBLISHED,
            is_available=True, chef=cls.chef,
        )
        cls.other_food = MenuItem.objects.create(
            name="Other chef meal", category="Meals", price="9.00", status=MenuItem.Status.PUBLISHED,
            is_available=True, chef=cls.other_chef,
        )
        cls.draft_food = MenuItem.objects.create(
            name="Draft meal", category="Meals", price="7.00", status=MenuItem.Status.DRAFT,
            is_available=True, chef=cls.chef,
        )
        cls.unavailable_food = MenuItem.objects.create(
            name="Unavailable meal", category="Meals", price="6.00", status=MenuItem.Status.PUBLISHED,
            is_available=False, chef=cls.chef,
        )
        cls.grocery = GroceryProduct.objects.create(
            name="Published greens", category="Vegetables", price="4.00", unit="kg", stock_quantity=4,
            status=GroceryProduct.Status.PUBLISHED, is_available=True,
            source_type=GroceryProduct.SourceType.CHEF, chef=cls.chef,
        )
        cls.other_grocery = GroceryProduct.objects.create(
            name="Other chef rice", category="Grains", price="5.00", unit="kg", stock_quantity=3,
            status=GroceryProduct.Status.PUBLISHED, is_available=True,
            source_type=GroceryProduct.SourceType.CHEF, chef=cls.other_chef,
        )
        cls.draft_grocery = GroceryProduct.objects.create(
            name="Draft beans", category="Vegetables", price="3.00", unit="kg", stock_quantity=2,
            status=GroceryProduct.Status.DRAFT, is_available=True,
            source_type=GroceryProduct.SourceType.CHEF, chef=cls.chef,
        )
        cls.unavailable_grocery = GroceryProduct.objects.create(
            name="Unavailable beans", category="Vegetables", price="3.00", unit="kg", stock_quantity=2,
            status=GroceryProduct.Status.PUBLISHED, is_available=False,
            source_type=GroceryProduct.SourceType.CHEF, chef=cls.chef,
        )
        cls.out_of_stock_grocery = GroceryProduct.objects.create(
            name="Out of stock beans", category="Vegetables", price="3.00", unit="kg", stock_quantity=0,
            status=GroceryProduct.Status.PUBLISHED, is_available=True,
            source_type=GroceryProduct.SourceType.CHEF, chef=cls.chef,
        )
        cls.central = GroceryProduct.objects.create(
            name="Central rice", category="Grains", price="2.00", unit="kg", stock_quantity=4,
            status=GroceryProduct.Status.PUBLISHED, is_available=True,
            source_type=GroceryProduct.SourceType.CENTRAL,
        )

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(self.chef_user)

    @staticmethod
    def upload(raw, mime, name="sample"):
        return SimpleUploadedFile(name, raw, content_type=mime)

    def test_accepts_valid_jpeg_png_and_webp_uploads(self):
        for image_format, mime, suffix in (
            ("JPEG", "image/jpeg", ".jpg"),
            ("PNG", "image/png", ".png"),
            ("WEBP", "image/webp", ".webp"),
        ):
            with self.subTest(image_format=image_format):
                response = self.client.patch(
                    f"/api/chef/foods/{self.food.pk}/",
                    {"image": self.upload(image_bytes(image_format), mime, f"dish{suffix}")},
                    format="multipart",
                )
                self.assertEqual(response.status_code, 200, response.data)
                saved = ProductImage.objects.get(menu_item=self.food)
                self.assertEqual(saved.content_type, mime)
                self.assertEqual(saved.data, image_bytes(image_format))
                self.assertEqual(response.data["has_uploaded_image"], True)

        response = self.client.patch(
            f"/api/chef/grocery-products/{self.grocery.pk}/",
            {"image": self.upload(image_bytes("PNG"), "image/png", "greens.png")},
            format="multipart",
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(ProductImage.objects.filter(grocery_product=self.grocery).exists())

    def test_create_food_and_grocery_with_images(self):
        food_response = self.client.post("/api/chef/foods/", {
            "name": "Uploaded meal", "category": "Meals", "price": "12.00",
            "image": self.upload(image_bytes("JPEG"), "image/jpeg", "meal.jpg"),
        }, format="multipart")
        self.assertEqual(food_response.status_code, 201, food_response.data)
        created_food = MenuItem.objects.get(pk=food_response.data["id"])
        self.assertEqual(created_food.chef_id, self.chef.pk)
        self.assertTrue(ProductImage.objects.filter(menu_item=created_food).exists())

        grocery_response = self.client.post("/api/chef/grocery-products/", {
            "name": "Uploaded produce", "category": "Vegetables", "price": "2.50", "unit": "kg",
            "stock_quantity": "5", "image": self.upload(image_bytes("WEBP"), "image/webp", "produce.webp"),
        }, format="multipart")
        self.assertEqual(grocery_response.status_code, 201, grocery_response.data)
        created_grocery = GroceryProduct.objects.get(pk=grocery_response.data["id"])
        self.assertEqual(created_grocery.chef_id, self.chef.pk)
        self.assertEqual(created_grocery.source_type, GroceryProduct.SourceType.CHEF)
        self.assertTrue(ProductImage.objects.filter(grocery_product=created_grocery).exists())

    def test_rejects_unsupported_mime_and_invalid_image_content(self):
        gif = BytesIO()
        Image.new("RGB", (4, 4)).save(gif, format="GIF")
        cases = (
            (self.upload(gif.getvalue(), "image/gif", "animated.gif"), "unsupported format"),
            (self.upload(b"not an image", "image/jpeg", "fake.jpg"), "invalid content"),
            (self.upload(image_bytes("PNG"), "image/jpeg", "mismatched.jpg"), "MIME mismatch"),
        )
        for file, label in cases:
            with self.subTest(label=label):
                response = self.client.patch(f"/api/chef/foods/{self.food.pk}/", {"image": file}, format="multipart")
                self.assertEqual(response.status_code, 400)
        self.assertFalse(ProductImage.objects.filter(menu_item=self.food).exists())

    def test_rejects_upload_over_five_mib(self):
        response = self.client.patch(
            f"/api/chef/foods/{self.food.pk}/",
            {"image": self.upload(b"x" * (MAX_PRODUCT_IMAGE_BYTES + 1), "image/png", "large.png")},
            format="multipart",
        )
        self.assertEqual(response.status_code, 400)
        self.assertFalse(ProductImage.objects.filter(menu_item=self.food).exists())

    def test_public_image_retrieval_is_binary_cached_and_only_for_visible_products(self):
        raw = image_bytes("PNG")
        ProductImage.objects.create(menu_item=self.food, content_type="image/png", byte_size=len(raw), data=raw)
        response = self.client.get(f"/api/v1/foods/{self.food.pk}/image/", HTTP_HOST="localhost")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "image/png")
        self.assertEqual(response["X-Content-Type-Options"], "nosniff")
        self.assertEqual(response.content, raw)
        self.assertIn("public", response["Cache-Control"])

        draft_raw = image_bytes("JPEG")
        ProductImage.objects.create(menu_item=self.draft_food, content_type="image/jpeg", byte_size=len(draft_raw), data=draft_raw)
        unavailable_raw = image_bytes("WEBP")
        ProductImage.objects.create(menu_item=self.unavailable_food, content_type="image/webp", byte_size=len(unavailable_raw), data=unavailable_raw)
        self.assertEqual(self.client.get(f"/api/v1/foods/{self.draft_food.pk}/image/", HTTP_HOST="localhost").status_code, 404)
        self.assertEqual(self.client.get(f"/api/v1/foods/{self.unavailable_food.pk}/image/", HTTP_HOST="localhost").status_code, 404)

        grocery_raw = image_bytes("WEBP")
        ProductImage.objects.create(grocery_product=self.grocery, content_type="image/webp", byte_size=len(grocery_raw), data=grocery_raw)
        self.assertEqual(self.client.get(f"/api/v1/grocery-products/{self.grocery.pk}/image/", HTTP_HOST="localhost").content, grocery_raw)
        for hidden in (self.draft_grocery, self.unavailable_grocery, self.out_of_stock_grocery, self.central):
            if hidden == self.central:
                continue
            row = ProductImage.objects.create(grocery_product=hidden, content_type="image/png", byte_size=len(raw), data=raw)
            self.assertEqual(self.client.get(f"/api/v1/grocery-products/{hidden.pk}/image/", HTTP_HOST="localhost").status_code, 404)

    def test_customer_serializers_use_uploaded_urls_and_keep_legacy_urls_as_fallback(self):
        customer = APIClient()
        customer.force_authenticate(self.customer)
        self.food.image_url = "https://images.example.test/legacy.jpg"
        self.food.save(update_fields=["image_url"])
        raw = image_bytes("JPEG")
        ProductImage.objects.create(menu_item=self.food, content_type="image/jpeg", byte_size=len(raw), data=raw)
        foods = customer.get("/api/v1/foods/", HTTP_HOST="localhost")
        self.assertEqual(foods.status_code, 200)
        food_data = next(item for item in foods.data if item["id"] == self.food.pk)
        self.assertTrue(food_data["image_url"].endswith(f"/api/v1/foods/{self.food.pk}/image/"))

        self.grocery.image_url = "https://images.example.test/legacy-grocery.jpg"
        self.grocery.save(update_fields=["image_url"])
        ProductImage.objects.create(grocery_product=self.grocery, content_type="image/png", byte_size=len(raw), data=raw)
        groceries = customer.get("/api/v1/grocery-products/", HTTP_HOST="localhost")
        grocery_data = next(item for item in groceries.data if item["id"] == self.grocery.pk)
        self.assertTrue(grocery_data["image_url"].endswith(f"/api/v1/grocery-products/{self.grocery.pk}/image/"))

        no_image = next(item for item in foods.data if item["id"] == self.other_food.pk)
        self.assertIsNone(no_image["image_url"])
        self.assertEqual(self.other_food.image_url, "")

    def test_replacement_failure_preserves_previous_image_and_listing(self):
        old_bytes = image_bytes("PNG")
        ProductImage.objects.create(menu_item=self.food, content_type="image/png", byte_size=len(old_bytes), data=old_bytes)
        original_name = self.food.name
        response = self.client.patch(
            f"/api/chef/foods/{self.food.pk}/",
            {"name": "Must not save", "image": self.upload(b"corrupt bytes", "image/png", "bad.png")},
            format="multipart",
        )
        self.assertEqual(response.status_code, 400)
        self.food.refresh_from_db()
        self.assertEqual(self.food.name, original_name)
        self.assertEqual(ProductImage.objects.get(menu_item=self.food).data, old_bytes)

    def test_remove_image_preserves_listing_and_legacy_url(self):
        legacy_url = "https://images.example.test/legacy.jpg"
        self.food.image_url = legacy_url
        self.food.save(update_fields=["image_url"])
        raw = image_bytes("JPEG")
        ProductImage.objects.create(menu_item=self.food, content_type="image/jpeg", byte_size=len(raw), data=raw)
        response = self.client.patch(f"/api/chef/foods/{self.food.pk}/", {"remove_image": "true"}, format="multipart")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertFalse(ProductImage.objects.filter(menu_item=self.food).exists())
        self.food.refresh_from_db()
        self.assertEqual(self.food.name, "Published meal")
        self.assertEqual(self.food.image_url, legacy_url)

    def test_customer_pending_and_other_chefs_cannot_modify_images(self):
        raw = image_bytes("PNG")
        ProductImage.objects.create(menu_item=self.other_food, content_type="image/png", byte_size=len(raw), data=raw)
        ProductImage.objects.create(grocery_product=self.other_grocery, content_type="image/png", byte_size=len(raw), data=raw)

        self.client.force_authenticate(self.customer)
        self.assertEqual(self.client.patch(f"/api/chef/foods/{self.food.pk}/", {"image": self.upload(raw, "image/png")}, format="multipart").status_code, 403)
        self.assertEqual(self.client.patch(f"/api/chef/grocery-products/{self.grocery.pk}/", {"image": self.upload(raw, "image/png")}, format="multipart").status_code, 403)

        self.client.force_authenticate(self.pending_user)
        self.assertEqual(self.client.patch(f"/api/chef/foods/{self.food.pk}/", {"image": self.upload(raw, "image/png")}, format="multipart").status_code, 403)

        self.client.force_authenticate(self.other_user)
        self.assertEqual(self.client.patch(f"/api/chef/foods/{self.food.pk}/", {"image": self.upload(raw, "image/png")}, format="multipart").status_code, 404)
        self.assertEqual(self.client.patch(f"/api/chef/grocery-products/{self.grocery.pk}/", {"image": self.upload(raw, "image/png")}, format="multipart").status_code, 404)
        self.assertEqual(self.client.get(f"/api/chef/foods/{self.food.pk}/image/").status_code, 404)
        self.assertEqual(self.client.get(f"/api/chef/grocery-products/{self.grocery.pk}/image/").status_code, 404)

        self.client.force_authenticate(self.chef_user)
        self.assertEqual(self.client.patch(f"/api/chef/grocery-products/{self.central.pk}/", {"image": self.upload(raw, "image/png")}, format="multipart").status_code, 404)
