import base64
from binascii import Error as Base64Error
from io import BytesIO

from PIL import Image, ImageOps

from app.core.errors import AppError
from app.modules.auth.schemas import MAX_AVATAR_BYTES


def normalize_avatar(encoded: str) -> bytes:
    try:
        raw = base64.b64decode(encoded, validate=True)
        if len(raw) > MAX_AVATAR_BYTES:
            raise AppError(422, "avatar_too_large")
        with Image.open(BytesIO(raw), formats=("JPEG", "PNG", "WEBP")) as image:
            if image.width * image.height > 16_000_000:
                raise AppError(422, "avatar_dimensions_too_large")
            if getattr(image, "is_animated", False):
                raise AppError(422, "invalid_avatar")
            oriented = ImageOps.exif_transpose(image)
            thumbnail = ImageOps.fit(oriented.convert("RGBA"), (256, 256), Image.Resampling.LANCZOS)
            output = BytesIO()
            thumbnail.save(output, format="WEBP", quality=85)
            return output.getvalue()
    except Image.DecompressionBombError:
        raise AppError(422, "avatar_dimensions_too_large") from None
    except (Base64Error, OSError, SyntaxError, ValueError):
        raise AppError(422, "invalid_avatar") from None
