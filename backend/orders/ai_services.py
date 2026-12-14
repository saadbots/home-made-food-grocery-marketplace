"""Small backend-only Gemini client; never logs prompts, responses, or credentials."""

import json
import re
import base64
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from django.conf import settings


class GeminiUnavailable(Exception):
    def __init__(self, message="Gemini is temporarily unavailable.", *, reason="unavailable"):
        super().__init__(message)
        self.reason = reason
        self.public_message = message


def gemini_generate(prompt, *, json_response=False, inline_file=None):
    api_key = settings.GEMINI_API_KEY
    if not api_key:
        raise GeminiUnavailable("Gemini is not configured.")
    model = settings.GEMINI_MODEL
    if not re.fullmatch(r"[A-Za-z0-9._-]{1,100}", model):
        raise GeminiUnavailable("Gemini model configuration is invalid.")
    endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    # Gemini 3.x ignores legacy sampling controls; omit them for forward compatibility.
    generation_config = {"maxOutputTokens": 500}
    if json_response:
        generation_config["responseMimeType"] = "application/json"
    parts = [{"text": prompt}]
    if inline_file is not None:
        mime_type, data = inline_file
        if mime_type not in {"application/pdf", "image/jpeg", "image/png", "image/webp"} or len(data) > 10 * 1024 * 1024:
            raise GeminiUnavailable("The report format or size is not supported.", reason="invalid_report")
        parts.append({"inline_data": {"mime_type": mime_type, "data": base64.b64encode(data).decode("ascii")}})
    payload = json.dumps({
        "systemInstruction": {"parts": [{"text": (
            "You are a concise assistant for a home food marketplace. Do not give medical diagnoses, "
            "treatment advice, or food-safety guarantees. Do not ask for private account details. "
            "Use only supplied marketplace context and the user's question."
        )}]},
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": generation_config,
    }).encode("utf-8")
    request = Request(endpoint, data=payload, headers={
        "Content-Type": "application/json",
        "x-goog-api-key": api_key,
    }, method="POST")
    try:
        with urlopen(request, timeout=settings.GEMINI_TIMEOUT_SECONDS) as response:
            parsed = json.loads(response.read(256 * 1024).decode("utf-8"))
    except HTTPError as error:
        # Never read or log the provider response body: it may include request details.
        if error.code == 401:
            raise GeminiUnavailable("Gemini rejected the API key. Check that backend/.env contains a valid Gemini API key.", reason="invalid_key") from error
        if error.code == 403:
            raise GeminiUnavailable("Gemini denied project or API access for this key. Check the key's project and API restrictions.", reason="project_access") from error
        if error.code == 404:
            raise GeminiUnavailable("Gemini could not find this model for the requested API. Check GEMINI_MODEL.", reason="model") from error
        if error.code == 429:
            raise GeminiUnavailable("Gemini quota or request limits were reached. Try again later or check your quota.", reason="quota") from error
        if error.code == 400:
            raise GeminiUnavailable("Gemini rejected the request format. Check the model's supported request options.", reason="request") from error
        raise GeminiUnavailable("Gemini service returned an error. Try again later.", reason="provider") from error
    except (URLError, TimeoutError, OSError) as error:
        raise GeminiUnavailable("Gemini could not be reached. Check network access and try again.", reason="network") from error
    except ValueError as error:
        raise GeminiUnavailable("Gemini returned an unreadable response. Try again later.", reason="response") from error
    try:
        text = parsed["candidates"][0]["content"]["parts"][0]["text"]
    except (KeyError, IndexError, TypeError) as error:
        raise GeminiUnavailable("Gemini returned an empty response.") from error
    if not isinstance(text, str) or not text.strip():
        raise GeminiUnavailable("Gemini returned an empty response.")
    return text.strip()[:6000]
