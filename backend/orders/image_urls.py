from urllib.parse import urlsplit

from django.urls import reverse

from .models import ProductImage


def marketplace_image_url(serializer, obj, *, lookup_field, url_name):
    has_image = getattr(obj, "_has_uploaded_image", None)
    if has_image is None:
        has_image = ProductImage.objects.filter(**{lookup_field: obj.pk}).exists()
    if has_image:
        path = reverse(url_name, kwargs={"pk": obj.pk})
        request = serializer.context.get("request")
        return request.build_absolute_uri(path) if request is not None else path

    legacy_url = obj.image_url
    if not legacy_url:
        return None
    parsed = urlsplit(legacy_url)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname or parsed.username or parsed.password:
        return None
    return legacy_url
