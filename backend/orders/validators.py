from urllib.parse import urlsplit

from django.core.exceptions import ValidationError


def validate_public_http_image_url(value):
    if not value:
        return
    parsed = urlsplit(value)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname or parsed.username or parsed.password:
        raise ValidationError("Use a public HTTP or HTTPS image URL without embedded credentials.")
