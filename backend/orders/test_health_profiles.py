from io import BytesIO

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from PIL import Image
from rest_framework.test import APIClient

from .models import AccountProfile, ChefProfile, CustomerProfile, MedicalReport, MenuItem

User = get_user_model()


def image_bytes(fmt="PNG"):
    output = BytesIO()
    Image.new("RGB", (4, 4), color=(20, 90, 30)).save(output, format=fmt)
    return output.getvalue()


def pdf_bytes():
    # Minimal signature plus EOF marker; server validates its type and bounds without parsing content.
    return b"%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF\n"


class CustomerHealthApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.customer_user, self.customer = self.make_customer("one@example.test")
        self.other_user, self.other_customer = self.make_customer("two@example.test")
        self.chef_user = User.objects.create_user(username="health-chef", email="chef@example.test", password="Test-password-2026!")
        self.chef_account = AccountProfile.objects.create(user=self.chef_user, role=AccountProfile.Role.CHEF)
        self.chef = ChefProfile.objects.create(account=self.chef_account, approval_status=ChefProfile.ApprovalStatus.APPROVED)
        self.client.force_authenticate(self.customer_user)

    def make_customer(self, email):
        user = User.objects.create_user(username=email, email=email, password="Test-password-2026!")
        account = AccountProfile.objects.create(user=user, role=AccountProfile.Role.CUSTOMER)
        return user, CustomerProfile.objects.create(account=account)

    def file(self, raw, mime, name="report"):
        return SimpleUploadedFile(name, raw, content_type=mime)

    def test_uploads_supported_pdf_and_image_types_to_private_table(self):
        for name, mime, raw in (
            ("lab.pdf", "application/pdf", pdf_bytes()),
            ("scan.jpg", "image/jpeg", image_bytes("JPEG")),
            ("scan.png", "image/png", image_bytes("PNG")),
            ("scan.webp", "image/webp", image_bytes("WEBP")),
        ):
            response = self.client.post("/api/customer/health/reports/", {"file": self.file(raw, mime, name)}, format="multipart")
            self.assertEqual(response.status_code, 201, response.data)
            report = MedicalReport.objects.get(pk=response.data["id"])
            self.assertEqual(report.customer, self.customer)
            self.assertEqual(bytes(report.data), raw)
            self.assertEqual(report.byte_size, len(raw))

    def test_rejects_wrong_type_spoofed_content_and_oversized_upload(self):
        invalid = self.client.post("/api/customer/health/reports/", {"file": self.file(b"not a pdf", "application/pdf", "bad.pdf")}, format="multipart")
        self.assertEqual(invalid.status_code, 400)
        spoofed = self.client.post("/api/customer/health/reports/", {"file": self.file(image_bytes("PNG"), "image/jpeg", "x.jpg")}, format="multipart")
        self.assertEqual(spoofed.status_code, 400)
        large = self.client.post("/api/customer/health/reports/", {"file": self.file(b"%PDF-" + b"x" * (MedicalReport.MAX_SIZE_BYTES + 1), "application/pdf", "big.pdf")}, format="multipart")
        self.assertEqual(large.status_code, 400)
        self.assertEqual(MedicalReport.objects.count(), 0)

    def test_report_list_download_replace_and_delete_are_customer_private(self):
        original = pdf_bytes()
        created = self.client.post("/api/customer/health/reports/", {"file": self.file(original, "application/pdf", "private.pdf")}, format="multipart")
        report_id = created.data["id"]
        self.assertEqual(self.client.get("/api/customer/health/reports/").data[0]["id"], report_id)
        download = self.client.get(f"/api/customer/health/reports/{report_id}/download/")
        self.assertEqual(download.content, original)
        self.assertIn("attachment", download["Content-Disposition"])
        self.assertEqual(download["Cache-Control"], "private, no-store")
        self.other_user.account_profile  # Ensure profile is available without relying on request data.
        self.client.force_authenticate(self.other_user)
        self.assertEqual(self.client.get(f"/api/customer/health/reports/{report_id}/download/").status_code, 404)
        self.assertEqual(self.client.delete(f"/api/customer/health/reports/{report_id}/").status_code, 404)
        self.client.force_authenticate(self.customer_user)
        invalid = self.client.patch(f"/api/customer/health/reports/{report_id}/", {"file": self.file(b"invalid", "application/pdf", "replacement.pdf")}, format="multipart")
        self.assertEqual(invalid.status_code, 400)
        report = MedicalReport.objects.get(pk=report_id)
        self.assertEqual(bytes(report.data), original)
        replacement = b"%PDF-1.5\nnew\n%%EOF\n"
        replaced = self.client.patch(f"/api/customer/health/reports/{report_id}/", {"file": self.file(replacement, "application/pdf", "new.pdf")}, format="multipart")
        self.assertEqual(replaced.status_code, 200, replaced.data)
        self.assertEqual(bytes(MedicalReport.objects.get(pk=report_id).data), replacement)
        self.assertEqual(self.client.delete(f"/api/customer/health/reports/{report_id}/").status_code, 204)

    def test_chef_and_anonymous_users_cannot_access_reports_or_health_profile(self):
        self.client.force_authenticate(self.chef_user)
        self.assertEqual(self.client.get("/api/customer/health/reports/").status_code, 403)
        self.assertEqual(self.client.post("/api/customer/health/reports/", {}, format="multipart").status_code, 403)
        self.assertEqual(self.client.get("/api/customer/profile/").status_code, 403)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get("/api/customer/health/reports/").status_code, 401)

    def test_profile_health_fields_and_allergy_insights_are_customer_scoped(self):
        saved = self.client.patch("/api/customer/profile/", {
            "allergies": "peanut", "health_goals": "balanced meals", "health_conditions": "optional private note",
        }, format="json")
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.data["health_goals"], "balanced meals")
        safe = MenuItem.objects.create(name="Vegetable soup", category="Soup", price="5.00", allergens="celery", ingredients="lentils, celery, salt", chef=self.chef)
        risky = MenuItem.objects.create(name="Peanut noodles", category="Meal", price="6.00", allergens="peanuts", ingredients="noodles, peanut sauce", chef=self.chef)
        unknown = MenuItem.objects.create(name="Daily special", category="Meal", price="4.00", allergens="", chef=self.chef)
        response = self.client.get("/api/customer/health/insights/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual([row["id"] for row in response.data["recommendations"]], [safe.id])
        self.assertEqual([row["id"] for row in response.data["excluded_matches"]], [risky.id])
        self.assertEqual([row["id"] for row in response.data["allergen_information_unknown"]], [unknown.id])
        self.assertFalse(response.data["ai_provider_configured"])
        self.client.force_authenticate(self.other_user)
        other_profile = self.client.get("/api/customer/profile/").data
        self.assertEqual(other_profile["allergies"], "")
        self.assertEqual(other_profile["health_conditions"], "")
