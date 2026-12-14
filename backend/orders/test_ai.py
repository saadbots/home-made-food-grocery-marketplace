from unittest.mock import patch
from urllib.error import HTTPError

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from .ai_api import SYNTHETIC_REPORT
from .models import AccountProfile, ChefProfile, CustomerProfile, MedicalReport, MenuItem
from .ai_services import GeminiUnavailable, gemini_generate

User = get_user_model()
PASSWORD = "AI-test-password-2026!"


class AiAssistantApiTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.customer_user, self.customer = self.make_account("customer-ai@example.test", "customer")
        self.chef_user, self.chef_profile = self.make_account("chef-ai@example.test", "chef")
        self.chef_profile.approval_status = ChefProfile.ApprovalStatus.APPROVED
        self.chef_profile.save()

    def make_account(self, email, role):
        user = User.objects.create_user(username=email, email=email, password=PASSWORD)
        account = AccountProfile.objects.create(user=user, role=role)
        if role == "customer":
            return user, CustomerProfile.objects.create(account=account)
        return user, ChefProfile.objects.create(account=account)

    def test_authentication_role_permissions_and_pending_chef_block(self):
        self.assertEqual(self.client.post("/api/assistant/chat/", {"message": "How do I browse?"}, format="json").status_code, 401)
        self.client.force_authenticate(self.customer_user)
        self.assertEqual(self.client.post("/api/customer/health/reports/demo-analysis/", {}, format="json").status_code, 200)
        self.client.force_authenticate(self.chef_user)
        self.assertEqual(self.client.post("/api/customer/health/reports/demo-analysis/", {}, format="json").status_code, 403)
        self.assertEqual(self.client.post("/api/assistant/chat/", {"message": "How do I manage my menu?"}, format="json").status_code, 200)
        pending_user, _ = self.make_account("pending-ai@example.test", "chef")
        self.client.force_authenticate(pending_user)
        self.assertEqual(self.client.post("/api/assistant/chat/", {"message": "How do I manage my menu?"}, format="json").status_code, 403)
        self.assertEqual(self.client.get("/api/assistant/status/").status_code, 403)

    @override_settings(GEMINI_API_KEY="")
    @patch("orders.ai_api.gemini_generate")
    def test_no_key_uses_local_response_without_provider_call(self, provider):
        self.client.force_authenticate(self.customer_user)
        response = self.client.post("/api/assistant/chat/", {"message": "How does grocery browsing work?", "external_ai_consent": True}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["provider"], "local")
        self.assertTrue(response.data["speech_ready"])
        provider.assert_not_called()

    @override_settings(GEMINI_API_KEY="", GEMINI_MODEL="gemini-3.5-flash-lite")
    def test_status_endpoint_reports_only_configuration_and_model(self):
        self.client.force_authenticate(self.customer_user)
        response = self.client.get("/api/assistant/status/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, {
            "configured": False,
            "model": "gemini-3.5-flash-lite",
            "endpoint": "Gemini Developer API generateContent",
        })
        self.assertNotIn("key", response.data)

    @override_settings(GEMINI_API_KEY="test-key")
    def test_provider_http_errors_have_safe_actionable_categories(self):
        for code, reason, message_fragment in (
            (401, "invalid_key", "API key"), (403, "project_access", "project or API access"),
            (404, "model", "GEMINI_MODEL"), (429, "quota", "quota"),
            (400, "request", "request format"), (503, "provider", "service"),
        ):
            with self.subTest(code=code), patch("orders.ai_services.urlopen", side_effect=HTTPError("https://example.invalid", code, "redacted", None, None)):
                with self.assertRaises(GeminiUnavailable) as raised:
                    gemini_generate("safe test prompt")
                self.assertEqual(raised.exception.reason, reason)
                self.assertIn(message_fragment, raised.exception.public_message)

    @override_settings(GEMINI_API_KEY="test-key")
    @patch("orders.ai_api.gemini_generate", return_value="Use the Food & menus area to manage listings.")
    def test_consented_customer_request_calls_gemini_without_profile_health_data(self, provider):
        self.customer.allergies = "private-peanut-allergy"
        self.customer.health_conditions = "private-health-condition"
        self.customer.save()
        MenuItem.objects.create(name="Public Lentil Bowl", category="Meal", price="8.00", chef=self.chef_profile)
        self.client.force_authenticate(self.customer_user)
        response = self.client.post("/api/assistant/chat/", {"message": "What meals are listed?", "external_ai_consent": True}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["provider"], "gemini")
        prompt = provider.call_args.args[0]
        self.assertIn("Public Lentil Bowl", prompt)
        self.assertNotIn("private-peanut-allergy", prompt)
        self.assertNotIn("private-health-condition", prompt)

    @override_settings(GEMINI_API_KEY="test-key")
    @patch("orders.ai_api.gemini_generate", return_value="The cart page shows your current items.")
    def test_ordinary_chat_uses_gemini_by_default_and_supports_short_history(self, provider):
        self.client.force_authenticate(self.customer_user)
        response = self.client.post("/api/assistant/chat/", {
            "message": "Take me there", "conversation_history": [
                {"role": "user", "text": "Where can I review my items?"},
                {"role": "assistant", "text": "Open your cart."},
            ],
        }, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["provider"], "gemini")
        self.assertIn("Take me there", provider.call_args.args[0])
        self.assertIn("Open your cart", provider.call_args.args[0])

    @override_settings(GEMINI_API_KEY="test-key")
    @patch("orders.ai_api.gemini_generate")
    def test_personal_health_prompt_is_blocked_before_external_provider(self, provider):
        self.client.force_authenticate(self.customer_user)
        response = self.client.post("/api/assistant/chat/", {"message": "What meals fit my allergy to peanuts?", "external_ai_consent": True}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["provider"], "local_privacy_guard")
        provider.assert_not_called()

    @override_settings(GEMINI_API_KEY="test-key")
    @patch("orders.ai_api.gemini_generate")
    def test_private_health_in_prior_conversation_is_not_sent(self, provider):
        self.client.force_authenticate(self.customer_user)
        response = self.client.post("/api/assistant/chat/", {
            "message": "What should I browse?", "conversation_history": [
                {"role": "user", "text": "My peanut allergy is severe."},
            ],
        }, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["provider"], "local_privacy_guard")
        provider.assert_not_called()

    def test_input_validation_and_provider_failure_are_graceful(self):
        self.client.force_authenticate(self.customer_user)
        self.assertEqual(self.client.post("/api/assistant/chat/", {"message": "x" * 2001}, format="json").status_code, 400)
        self.assertEqual(self.client.post("/api/assistant/chat/", {"message": " "}, format="json").status_code, 400)
        with override_settings(GEMINI_API_KEY="test-key"), patch("orders.ai_api.gemini_generate", side_effect=GeminiUnavailable):
            response = self.client.post("/api/assistant/chat/", {"message": "How can I publish a food listing?", "external_ai_consent": True}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["provider"], "local_fallback")

    @override_settings(GEMINI_API_KEY="test-key")
    @patch("orders.ai_api.gemini_generate", return_value='{"action":"navigate","target":"cart","value":null,"quantity":null,"clarification":null}')
    def test_voice_intent_returns_structured_data_from_consented_text_only(self, provider):
        self.client.force_authenticate(self.customer_user)
        response = self.client.post("/api/assistant/chat/", {
            "message": "Can you open my shopping basket?", "mode": "voice_intent",
            "external_ai_consent": True, "page_context": "customer_home",
            "available_actions": ["navigate", "back", "confirm", "cancel"],
            "previous_action": "unknown",
        }, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["intent"]["action"], "navigate")
        prompt = provider.call_args.args[0]
        self.assertIn('Page: customer_home', prompt)
        self.assertNotIn("delivery_address", prompt)
        provider.assert_called_once()

    @override_settings(GEMINI_API_KEY="test-key")
    @patch("orders.ai_api.gemini_generate", return_value='{"action":"delete_listing","target":null,"value":null,"quantity":null,"clarification":null}')
    def test_voice_intent_rejects_action_not_available_on_page(self, provider):
        self.client.force_authenticate(self.customer_user)
        response = self.client.post("/api/assistant/chat/", {
            "message": "Delete something", "mode": "voice_intent", "external_ai_consent": True,
            "page_context": "customer_home", "available_actions": ["navigate"],
        }, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["intent"]["action"], "unknown")
        self.assertTrue(response.data["intent"]["clarification"])

    @override_settings(GEMINI_API_KEY="")
    @patch("orders.ai_api.gemini_generate")
    def test_voice_intent_without_consent_or_key_returns_no_executable_intent(self, provider):
        self.client.force_authenticate(self.customer_user)
        response = self.client.post("/api/assistant/chat/", {
            "message": "Take me to my cart", "mode": "voice_intent", "external_ai_consent": False,
            "page_context": "customer_home", "available_actions": ["navigate"],
        }, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.data["intent"])
        self.assertEqual(response.data["provider"], "local")
        provider.assert_not_called()

    @override_settings(GEMINI_API_KEY="test-key")
    @patch("orders.ai_api.gemini_generate")
    def test_voice_intent_keeps_private_text_away_from_gemini(self, provider):
        self.client.force_authenticate(self.customer_user)
        response = self.client.post("/api/assistant/chat/", {
            "message": "My delivery address is 14 Main Road", "mode": "voice_intent",
            "external_ai_consent": True, "page_context": "checkout",
            "available_actions": ["fill_form"],
        }, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["provider"], "local_privacy_guard")
        self.assertIsNone(response.data["intent"])
        provider.assert_not_called()

    def test_assistant_rate_limit_is_enforced(self):
        cache.clear()
        self.client.force_authenticate(self.customer_user)
        payload = {"message": "How does the marketplace work?", "external_ai_consent": False}
        for _ in range(12):
            self.assertEqual(self.client.post("/api/assistant/chat/", payload, format="json").status_code, 200)
        self.assertEqual(self.client.post("/api/assistant/chat/", payload, format="json").status_code, 429)

    @override_settings(GEMINI_API_KEY="test-key")
    @patch("orders.ai_api.gemini_generate", return_value='{"health_condition_candidates":["candidate"],"dietary_restriction_candidates":[],"allergy_candidates":["sample allergy"],"review_note":"Check it."}')
    def test_synthetic_analysis_never_reads_or_sends_uploaded_report_and_does_not_save(self, provider):
        MedicalReport.objects.create(
            customer=self.customer, original_name="private.pdf", content_type="application/pdf",
            byte_size=len(b"private report secret"), sha256="a" * 64, data=b"private report secret",
        )
        before = (self.customer.health_conditions, self.customer.dietary_restrictions, self.customer.allergies)
        self.client.force_authenticate(self.customer_user)
        response = self.client.post("/api/customer/health/reports/demo-analysis/", {"external_ai_consent": True}, format="json")
        self.assertEqual(response.status_code, 200)
        prompt = provider.call_args.args[0]
        self.assertIn(SYNTHETIC_REPORT, prompt)
        self.assertNotIn("private report secret", prompt)
        self.assertTrue(response.data["synthetic"])
        self.assertFalse(response.data["saved_to_profile"])
        self.customer.refresh_from_db()
        self.assertEqual((self.customer.health_conditions, self.customer.dietary_restrictions, self.customer.allergies), before)

    @override_settings(GEMINI_API_KEY="")
    def test_synthetic_analysis_works_locally_without_consent_or_api_key(self):
        self.client.force_authenticate(self.customer_user)
        response = self.client.post("/api/customer/health/reports/demo-analysis/", {}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["provider"], "local_synthetic_demo")
        self.assertIn("Peanut", response.data["candidates"]["allergy_candidates"][0])

    @override_settings(GEMINI_API_KEY="test-key")
    @patch("orders.health_api.gemini_generate", return_value='{"dietary_preferences":["Vegetarian"],"dietary_restrictions":["Avoid sodium"],"allergies":["Peanut allergy (reported)"],"health_conditions":["Type 2 diabetes (reported)"],"health_goals":[]}')
    def test_owned_report_analysis_requires_consent_prefills_candidates_without_saving(self, provider):
        report = MedicalReport.objects.create(
            customer=self.customer, original_name="private.pdf", content_type="application/pdf",
            byte_size=len(b"%PDF-private"), sha256="b" * 64, data=b"%PDF-private",
        )
        self.client.force_authenticate(self.customer_user)
        denied = self.client.post(f"/api/customer/health/reports/{report.pk}/analyze/", {"external_ai_consent": False}, format="json")
        self.assertEqual(denied.status_code, 400)
        provider.assert_not_called()
        before = (self.customer.dietary_preferences, self.customer.dietary_restrictions, self.customer.allergies, self.customer.health_conditions, self.customer.health_goals)
        response = self.client.post(f"/api/customer/health/reports/{report.pk}/analyze/", {"external_ai_consent": True}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["candidates"]["dietary_preferences"], ["Vegetarian"])
        self.assertFalse(response.data["saved_to_profile"])
        self.assertEqual(provider.call_args.kwargs["inline_file"], ("application/pdf", b"%PDF-private"))
        self.customer.refresh_from_db()
        self.assertEqual((self.customer.dietary_preferences, self.customer.dietary_restrictions, self.customer.allergies, self.customer.health_conditions, self.customer.health_goals), before)

    @override_settings(GEMINI_API_KEY="test-key")
    @patch("orders.health_api.gemini_generate")
    def test_report_analysis_does_not_allow_another_customer_report_or_chef(self, provider):
        report = MedicalReport.objects.create(
            customer=self.customer, original_name="private.pdf", content_type="application/pdf",
            byte_size=len(b"%PDF-private"), sha256="c" * 64, data=b"%PDF-private",
        )
        other_user, other = self.make_account("other-customer-ai@example.test", "customer")
        self.client.force_authenticate(other_user)
        self.assertEqual(self.client.post(f"/api/customer/health/reports/{report.pk}/analyze/", {"external_ai_consent": True}, format="json").status_code, 404)
        self.client.force_authenticate(self.chef_user)
        self.assertEqual(self.client.post(f"/api/customer/health/reports/{report.pk}/analyze/", {"external_ai_consent": True}, format="json").status_code, 403)
        provider.assert_not_called()

    @override_settings(GEMINI_API_KEY="")
    @patch("orders.health_api.gemini_generate")
    def test_report_analysis_without_key_never_sends_report(self, provider):
        report = MedicalReport.objects.create(
            customer=self.customer, original_name="private.pdf", content_type="application/pdf",
            byte_size=len(b"%PDF-private"), sha256="d" * 64, data=b"%PDF-private",
        )
        self.client.force_authenticate(self.customer_user)
        response = self.client.post(f"/api/customer/health/reports/{report.pk}/analyze/", {"external_ai_consent": True}, format="json")
        self.assertEqual(response.status_code, 503)
        provider.assert_not_called()

    @override_settings(GEMINI_API_KEY="test-key")
    @patch("orders.ai_api.gemini_generate", return_value="Orders are shown in the Chef panel.")
    def test_chef_context_contains_only_own_order_aggregates_and_own_listings(self, provider):
        own = MenuItem.objects.create(name="Chef private menu label", category="Meal", price="6.00", chef=self.chef_profile)
        other_user, other_profile = self.make_account("other-chef-ai@example.test", "chef")
        other_profile.approval_status = ChefProfile.ApprovalStatus.APPROVED
        other_profile.save()
        MenuItem.objects.create(name="Another Chef confidential menu", category="Meal", price="6.00", chef=other_profile)
        self.client.force_authenticate(self.chef_user)
        response = self.client.post("/api/assistant/chat/", {"message": "How do I review my own orders and listings?", "external_ai_consent": True}, format="json")
        self.assertEqual(response.status_code, 200)
        prompt = provider.call_args.args[0]
        self.assertIn(own.name, prompt)
        self.assertNotIn("Another Chef confidential menu", prompt)
        self.assertIn("own_order_counts_by_status", prompt)
        self.assertNotIn("delivery_address", prompt)
        self.assertNotIn("customer_phone", prompt)
