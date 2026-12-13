import hashlib
import warnings
from dataclasses import dataclass
from io import BytesIO

from django.core.files.uploadhandler import FileUploadHandler, StopUpload
from django.http import HttpResponse, HttpResponseNotModified
from PIL import Image, UnidentifiedImageError
from rest_framework import serializers


MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024
MAX_PRODUCT_IMAGE_PIXELS = 25_000_000
FORMAT_CONTENT_TYPES = {
    "JPEG": "image/jpeg",
    "PNG": "image/png",
    "WEBP": "image/webp",
}
ALLOWED_CONTENT_TYPES = frozenset(FORMAT_CONTENT_TYPES.values())


@dataclass(frozen=True)
class ValidatedProductImage:
    data: bytes
    content_type: str
    byte_size: int


class ProductImageUploadField(serializers.FileField):
    """Validate upload size, declared MIME, actual format, and full image decoding."""

    def to_internal_value(self, data):
        uploaded = super().to_internal_value(data)
        if uploaded.size > MAX_PRODUCT_IMAGE_BYTES:
            raise serializers.ValidationError("Image uploads must be 5 MB or smaller.")

        declared_type = (uploaded.content_type or "").lower().strip()
        if declared_type not in ALLOWED_CONTENT_TYPES:
            raise serializers.ValidationError("Use a JPEG, PNG, or WebP image.")

        raw = uploaded.read(MAX_PRODUCT_IMAGE_BYTES + 1)
        uploaded.seek(0)
        if len(raw) > MAX_PRODUCT_IMAGE_BYTES:
            raise serializers.ValidationError("Image uploads must be 5 MB or smaller.")

        try:
            with warnings.catch_warnings():
                warnings.simplefilter("error", Image.DecompressionBombWarning)
                with Image.open(BytesIO(raw)) as image:
                    actual_type = FORMAT_CONTENT_TYPES.get(image.format or "")
                    if actual_type is None:
                        raise serializers.ValidationError("Use a JPEG, PNG, or WebP image.")
                    if actual_type != declared_type:
                        raise serializers.ValidationError("The image content does not match its MIME type.")
                    if image.width * image.height > MAX_PRODUCT_IMAGE_PIXELS:
                        raise serializers.ValidationError("The image dimensions are too large.")
                    if getattr(image, "n_frames", 1) != 1:
                        raise serializers.ValidationError("Animated or multi-frame images are not supported.")
                    image.verify()

                # verify() validates file structure; load() also exercises the pixel decoder.
                with Image.open(BytesIO(raw)) as image:
                    image.load()
        except serializers.ValidationError:
            raise
        except (Image.DecompressionBombError, Image.DecompressionBombWarning, UnidentifiedImageError, OSError, SyntaxError, ValueError) as error:
            raise serializers.ValidationError("The uploaded file is not a valid supported image.") from error

        return ValidatedProductImage(data=raw, content_type=actual_type, byte_size=len(raw))


class ProductImageSizeLimitUploadHandler(FileUploadHandler):
    """Stop oversized multipart bodies before Django stores an unbounded file."""

    chunk_size = 64 * 1024

    def receive_data_chunk(self, raw_data, start):
        if start + len(raw_data) > MAX_PRODUCT_IMAGE_BYTES:
            self.request.product_image_upload_too_large = True
            raise StopUpload(connection_reset=False)
        return raw_data

    def file_complete(self, file_size):
        return None


def product_image_response(request, product_image, *, public):
    """Serve raw bytes without embedding them in JSON responses."""
    etag = f'"{hashlib.sha256(product_image.data).hexdigest()}"'
    if request.headers.get("If-None-Match") == etag:
        response = HttpResponseNotModified()
    else:
        response = HttpResponse(product_image.data, content_type=product_image.content_type)
        response["Content-Length"] = str(product_image.byte_size)
        extension = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}[product_image.content_type]
        response["Content-Disposition"] = f'inline; filename="product-image.{extension}"'
    response["ETag"] = etag
    response["X-Content-Type-Options"] = "nosniff"
    response["Cache-Control"] = "public, max-age=3600" if public else "private, no-store"
    return response
