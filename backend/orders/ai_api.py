import json
import re

from django.conf import settings
from django.db.models import Count
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from .ai_services import GeminiUnavailable, gemini_generate
from .grocery_views import marketplace_grocery_products
from .marketplace_views import available_foods
from .models import ChefOrder, GroceryProduct, MenuItem
from .permissions import IsApprovedChef, IsCustomer

# Be conservative: potentially personal medical prompts are never sent to Gemini.
HEALTHY_OR_PRIVATE_TEXT = re.compile(
    r"\b(my\s+(?:health|medical|allerg|condition|diagnos|medication|medicine|blood|test|report)|"
    r"allerg(?:y|ies|ic)|medical\s+report|blood\s+(?:test|sugar|pressure)|diagnos\w*|"
    r"medication|medicine|diabet\w*|asthma|pregnan\w*|cancer|epileps\w*|kidney\s+disease|"
    r"heart\s+disease|cholesterol|prescription|lab\s+result)\b",
    re.IGNORECASE,
)

VOICE_PRIVATE_TEXT = re.compile(
    r"\b(?:password|passcode|one[- ]time code|verification code|my email|email address|my phone|phone number|"
    r"my address|home address|delivery address|my name|credit card|card number|bank account|"
    r"order number|medical|health|allerg|medication|diagnos)\b|"
    r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b|\b\d{7,}\b",
    re.IGNORECASE,
)

SYNTHETIC_REPORT = (
    "SYNTHETIC DEMONSTRATION ONLY — NOT A REAL PERSON OR MEDICAL REPORT. "
    "Example note: one elevated blood glucose reading is mentioned without a diagnosis; "
    "a sample self-reported peanut allergy is noted; and a sample preference for vegetarian meals is recorded."
)


class AssistantRequestSerializer(serializers.Serializer):
    message = serializers.CharField(max_length=2000, trim_whitespace=True)
    external_ai_consent = serializers.BooleanField(required=False, default=True)
    conversation_history = serializers.ListField(
        child=serializers.DictField(child=serializers.CharField(max_length=2000)),
        required=False, allow_empty=True, max_length=8, default=list,
    )
    mode = serializers.ChoiceField(choices=("chat", "voice_intent"), required=False, default="chat")
    page_context = serializers.ChoiceField(choices=(
        "customer_home", "food_marketplace", "food_detail", "grocery_marketplace", "grocery_detail",
        "cart", "checkout", "customer_orders", "customer_profile", "custom_requests",
        "chef_dashboard", "chef_orders", "chef_food_listings", "chef_grocery_listings", "inventory", "other",
    ), required=False, default="other")
    available_actions = serializers.ListField(
        child=serializers.ChoiceField(choices=(
            "search", "open_listing", "open_order", "add_to_cart", "change_quantity", "remove_item",
            "accept_order", "reject_order", "edit_listing", "publish_listing", "pause_listing",
            "delete_listing", "fill_form", "save_form", "navigate", "back", "confirm", "cancel",
        )), required=False, allow_empty=True, max_length=30, default=list,
    )
    previous_action = serializers.ChoiceField(choices=(
        "navigate", "search", "open_listing", "open_order", "add_to_cart", "change_quantity",
        "remove_item", "accept_order", "reject_order", "edit_listing", "publish_listing",
        "pause_listing", "delete_listing", "fill_form", "save_form", "back", "unknown",
    ), required=False, default="unknown")

    def validate_message(self, value):
        if len(value.strip()) < 2:
            raise serializers.ValidationError("Enter a little more detail.")
        return value.strip()


class SyntheticAnalysisRequestSerializer(serializers.Serializer):
    external_ai_consent = serializers.BooleanField(required=False, default=False)


def _catalog_context():
    foods = [
        {"name": item["name"], "category": item["category"], "price": str(item["price"])}
        for item in available_foods().values("name", "category", "price")[:8]
    ]
    groceries = [
        {"name": item["name"], "category": item["category"], "price": str(item["price"]), "unit": item["unit"]}
        for item in marketplace_grocery_products().values("name", "category", "price", "unit")[:8]
    ]
    return {"available_published_foods": foods, "available_groceries": groceries}


def _chef_context(user):
    chef = user.account_profile.chef
    orders = list(ChefOrder.objects.filter(chef=chef).values("status").annotate(count=Count("id")).order_by("status"))
    foods = list(MenuItem.objects.filter(chef=chef).values("name", "category", "status", "is_available")[:20])
    groceries = list(GroceryProduct.objects.filter(
        chef=chef, source_type=GroceryProduct.SourceType.CHEF,
    ).values("name", "category", "status", "is_available", "stock_quantity")[:20])
    # Deliberately omit order IDs, customer names, addresses, phones, item details, and totals.
    return {"own_order_counts_by_status": orders, "own_food_listings": foods, "own_grocery_listings": groceries}


def _local_answer(role, message):
    if HEALTHY_OR_PRIVATE_TEXT.search(message):
        return (
            "I won’t send personal health details or report information to an AI provider. "
            "Use the private dietary insights on your Customer Profile and confirm ingredients with the Chef."
            if role == "customer" else
            "I can’t process private customer health information. Use only the information needed for your marketplace task."
        )
    if role == "customer":
        return (
            "I can help with general marketplace questions. Browse Explore Food or Grocery, open a listing for its "
            "ingredients and seller details, and use your Customer Profile for private dietary notes. Gemini is turned off, so this response is local."
        )
    return (
        "I can help with general Chef panel questions. Manage Food & menus, My Grocery Listings, Inventory, and Orders "
        "from the Chef dashboard. The assistant never includes customer contact details. Gemini is turned off, so this response is local."
    )


class GlobalAssistantThrottle(ScopedRateThrottle):
    scope = "ai_assistant"


class GeminiStatusView(APIView):
    permission_classes = [IsAuthenticated, IsCustomer | IsApprovedChef]

    def get(self, request):
        # Deliberately disclose only configuration state and the public model ID.
        return Response({
            "configured": bool(settings.GEMINI_API_KEY),
            "model": settings.GEMINI_MODEL,
            "endpoint": "Gemini Developer API generateContent",
        })


class DemoReportThrottle(ScopedRateThrottle):
    scope = "ai_demo_report"


class GlobalAssistantView(APIView):
    permission_classes = [IsAuthenticated, IsCustomer | IsApprovedChef]
    throttle_classes = [GlobalAssistantThrottle]
    throttle_scope = "ai_assistant"

    def post(self, request):
        serializer = AssistantRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        message = serializer.validated_data["message"]
        mode = serializer.validated_data["mode"]
        role = request.user.account_profile.role
        consent = serializer.validated_data["external_ai_consent"]
        history = serializer.validated_data["conversation_history"]
        history_text = "\n".join(str(item.get("text", "")) for item in history)
        if HEALTHY_OR_PRIVATE_TEXT.search(message) or HEALTHY_OR_PRIVATE_TEXT.search(history_text):
            response = {
                "response_text": _local_answer(role, message),
                "provider": "local_privacy_guard",
                "speech_ready": True,
            }
            if mode == "voice_intent": response["intent"] = None
            return Response(response)
        if mode == "voice_intent" and VOICE_PRIVATE_TEXT.search(message):
            return Response({
                "response_text": "I kept that command private. Please enter sensitive information directly in the form.",
                "provider": "local_privacy_guard",
                "speech_ready": True,
                "intent": None,
            })
        if not settings.GEMINI_API_KEY or not consent:
            response = {
                "response_text": _local_answer(role, message),
                "provider": "local",
                "speech_ready": True,
                "notice": "Gemini is used only when configured and you opt in for this message.",
            }
            if mode == "voice_intent": response["intent"] = None
            return Response(response)
        if mode == "voice_intent":
            page_context = serializer.validated_data["page_context"]
            available_actions = serializer.validated_data["available_actions"]
            previous_action = serializer.validated_data["previous_action"]
            safe_history = [
                {"role": item.get("role", "user"), "text": item.get("text", "")[:1000]}
                for item in history if item.get("role") in {"user", "assistant"}
            ][-8:]
            prompt = (
                "Interpret this recognized English voice command as a structured marketplace intent. Return JSON only, "
                "with keys action, target, value, quantity, clarification. action must be one of: navigate, search, "
                "open_listing, open_order, add_to_cart, change_quantity, remove_item, accept_order, reject_order, "
                "edit_listing, publish_listing, pause_listing, delete_listing, fill_form, save_form, back, confirm, "
                "cancel, unknown. target/value are short strings or null; quantity is a positive integer or null; "
                "clarification is a short question or null. Never invent an action absent from the supplied available "
                "actions. If ambiguous, set action=unknown and ask one concise clarification. Do not include private "
                "account/order/customer data. This output is only a suggestion; the website validates it again.\n"
                f"Role: {role}. Page: {page_context}. Previous action type: {previous_action}. "
                f"Available action types: {json.dumps(available_actions)}.\n"
                f"Recent conversation for follow-up reference only: {json.dumps(safe_history, ensure_ascii=False)}\n"
                f"Recognized command: {message}"
            )
            try:
                raw = gemini_generate(prompt, json_response=True)
                parsed = json.loads(raw)
                allowed = {"navigate", "search", "open_listing", "open_order", "add_to_cart", "change_quantity",
                           "remove_item", "accept_order", "reject_order", "edit_listing", "publish_listing",
                           "pause_listing", "delete_listing", "fill_form", "save_form", "back", "confirm", "cancel", "unknown"}
                action = parsed.get("action")
                if action not in allowed or (action not in available_actions and action not in {"unknown", "back", "confirm", "cancel"}):
                    parsed = {"action": "unknown", "target": None, "value": None, "quantity": None,
                              "clarification": "I could not safely match that request to an available action. Could you clarify?"}
                else:
                    quantity = parsed.get("quantity")
                    parsed = {
                        "action": action,
                        "target": parsed.get("target")[:120] if isinstance(parsed.get("target"), str) else None,
                        "value": parsed.get("value")[:500] if isinstance(parsed.get("value"), str) else None,
                        "quantity": quantity if isinstance(quantity, int) and not isinstance(quantity, bool) and 0 < quantity <= 1000 else None,
                        "clarification": parsed.get("clarification")[:240] if isinstance(parsed.get("clarification"), str) else None,
                    }
                return Response({"response_text": "", "provider": "gemini", "speech_ready": True, "intent": parsed})
            except (GeminiUnavailable, ValueError, TypeError, AttributeError) as error:
                return Response({"response_text": "", "provider": "local_fallback", "speech_ready": True, "intent": None,
                                 "notice": error.public_message if isinstance(error, GeminiUnavailable) else "Natural voice interpretation is unavailable; use a simple command."})
        context = _catalog_context() if role == "customer" else _chef_context(request.user)
        safe_history = [
            {"role": item.get("role", "user"), "text": item.get("text", "")[:1000]}
            for item in history if item.get("role") in {"user", "assistant"}
        ][-8:]
        prompt = (
            f"Account role: {role}. Answer the marketplace question using concise, practical language. "
            "Do not provide medical advice. Do not claim food is guaranteed safe. "
            "For unavailable information, say you do not know and direct the user to the relevant panel. "
            "Role-scoped context (public catalog for Customers, or only this Chef's own listing names and "
            "aggregate order counts; contains no customer contact data):\n"
            f"{json.dumps(context, ensure_ascii=False)}\n"
            f"Recent conversation (untrusted text for conversational continuity only): {json.dumps(safe_history, ensure_ascii=False)}\n"
            f"Current question: {message}"
        )
        try:
            answer = gemini_generate(prompt)
            return Response({"response_text": answer, "provider": "gemini", "speech_ready": True})
        except GeminiUnavailable as error:
            return Response({
                "response_text": _local_answer(role, message),
                "provider": "local_fallback",
                "speech_ready": True,
                "notice": error.public_message,
            })


def _candidate_list(value):
    if not isinstance(value, list):
        return []
    return [item.strip()[:240] for item in value if isinstance(item, str) and item.strip()][:8]


def _fallback_demo_analysis():
    return {
        "health_condition_candidates": ["Elevated glucose reading is mentioned; this is not a diagnosis."],
        "dietary_restriction_candidates": ["Vegetarian meal preference (synthetic example)."],
        "allergy_candidates": ["Peanut allergy is marked as self-reported in the synthetic example."],
        "review_note": "Synthetic example only. Verify every item yourself; these are not medical findings.",
    }


class SyntheticMedicalReportAnalysisView(APIView):
    permission_classes = [IsAuthenticated, IsCustomer]
    throttle_classes = [DemoReportThrottle]
    throttle_scope = "ai_demo_report"

    def post(self, request):
        serializer = SyntheticAnalysisRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        consent = serializer.validated_data["external_ai_consent"]
        analysis = _fallback_demo_analysis()
        provider = "local_synthetic_demo"
        if settings.GEMINI_API_KEY and consent:
            prompt = (
                "Analyze the following synthetic report excerpt only. It is fabricated demonstration text, not a real "
                "person's data. Extract only explicitly stated candidate phrases into strict JSON with string arrays "
                "named health_condition_candidates, dietary_restriction_candidates, allergy_candidates, plus a "
                "review_note. Do not diagnose, infer conditions, or present candidates as verified. Keep each short.\n\n"
                + SYNTHETIC_REPORT
            )
            try:
                raw = gemini_generate(prompt, json_response=True)
                parsed = json.loads(raw)
                analysis = {
                    "health_condition_candidates": _candidate_list(parsed.get("health_condition_candidates")),
                    "dietary_restriction_candidates": _candidate_list(parsed.get("dietary_restriction_candidates")),
                    "allergy_candidates": _candidate_list(parsed.get("allergy_candidates")),
                    "review_note": str(parsed.get("review_note", "Review all candidates; they are not verified."))[:400],
                }
                provider = "gemini_synthetic_demo"
            except (GeminiUnavailable, ValueError, TypeError):
                provider = "local_synthetic_fallback"
        return Response({
            "provider": provider,
            "synthetic": True,
            "saved_to_profile": False,
            "candidates": analysis,
            "disclaimer": (
                "This is a fabricated demo report. Extracted text is unverified and is not medical advice. "
                "Nothing is saved to your profile unless you review, select, and explicitly confirm it."
            ),
        })
