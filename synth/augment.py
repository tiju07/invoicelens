"""Make clean renders look like real-world captures: scans, photocopies, phone photos, stains.

Each profile is deterministic for a given seed. Labels are unaffected: augmentation only changes
pixels, never content (no cropping beyond the page edge).
"""

import io
import random
from collections.abc import Callable

import cv2
import numpy as np
from augraphy.augmentations import (
    Brightness,
    Gamma,
    InkBleed,
    LightingGradient,
    LowInkRandomLines,
    LowLightNoise,
    ShadowCast,
    SubtleNoise,
)
from PIL import Image

Array = np.ndarray

PROFILES = ("clean", "scan", "photocopy", "phone", "stained", "low_light")
# Training mix: roughly a third clean, the rest spread across degradations.
WEIGHTS = (0.3, 0.2, 0.12, 0.2, 0.1, 0.08)


def _jpeg(img: Array, quality: int) -> Array:
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, quality])
    if not ok:
        raise RuntimeError("JPEG encode failed")
    out = cv2.imdecode(buf, cv2.IMREAD_COLOR)
    if out is None:
        raise RuntimeError("JPEG decode failed")
    return np.asarray(out)


def _rotate(img: Array, degrees: float) -> Array:
    h, w = img.shape[:2]
    m = cv2.getRotationMatrix2D((w / 2, h / 2), degrees, 1.0)
    return cv2.warpAffine(img, m, (w, h), borderValue=(255, 255, 255))


def _scan(img: Array, rng: random.Random) -> Array:
    img = InkBleed(intensity_range=(0.1, 0.25), p=1)(img)
    img = SubtleNoise(subtle_range=rng.randint(5, 12), p=1)(img)
    img = Gamma(gamma_range=(0.85, 1.15), p=1)(img)
    img = _rotate(img, rng.uniform(-1.8, 1.8))
    return _jpeg(img, rng.randint(65, 90))


def _photocopy(img: Array, rng: random.Random) -> Array:
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32)
    # Photocopiers crush mid-tones: push greys towards black or white.
    gray = np.clip((gray - 128) * rng.uniform(1.3, 1.8) + 128 + rng.uniform(-10, 20), 0, 255)
    gen = np.random.default_rng(rng.randint(0, 2**31))
    speckle = gen.random(gray.shape) < rng.uniform(0.001, 0.004)
    gray[speckle] = 0
    out = cv2.cvtColor(gray.astype(np.uint8), cv2.COLOR_GRAY2BGR)
    if rng.random() < 0.5:
        out = LowInkRandomLines(count_range=(3, 8), p=1)(out)
    out = cv2.GaussianBlur(out, (3, 3), 0) if rng.random() < 0.5 else out
    return _jpeg(_rotate(out, rng.uniform(-1, 1)), rng.randint(70, 90))


def _phone(img: Array, rng: random.Random) -> Array:
    h, w = img.shape[:2]
    pad = int(0.08 * w)
    bg_color = rng.choice([(70, 90, 120), (40, 40, 45), (150, 160, 170), (95, 120, 140)])
    canvas = np.full((h + 2 * pad, w + 2 * pad, 3), bg_color, np.uint8)
    noise = np.random.default_rng(rng.randint(0, 2**31)).integers(-12, 12, canvas.shape)
    canvas = np.clip(canvas.astype(int) + noise, 0, 255).astype(np.uint8)
    canvas[pad : pad + h, pad : pad + w] = img

    def j() -> float:
        return rng.uniform(0, 0.07) * float(w)

    src = np.array([[pad, pad], [pad + w, pad], [pad + w, pad + h], [pad, pad + h]], np.float32)
    dst = np.array(
        [
            [pad + j(), pad + j()],
            [pad + w - j(), pad + j()],
            [pad + w - j(), pad + h - j()],
            [pad + j(), pad + h - j()],
        ],
        np.float32,
    )
    warped = cv2.warpPerspective(
        canvas,
        cv2.getPerspectiveTransform(src, dst),
        (canvas.shape[1], canvas.shape[0]),
        borderMode=cv2.BORDER_REPLICATE,
    )
    warped = LightingGradient(max_brightness=255, min_brightness=rng.randint(90, 160), p=1)(warped)
    if rng.random() < 0.6:
        warped = ShadowCast(shadow_opacity_range=(0.2, 0.5), p=1)(warped)
    k = rng.choice([1, 3, 3, 5])
    if k > 1:
        warped = cv2.GaussianBlur(warped, (k, k), 0)
    return _jpeg(warped, rng.randint(55, 85))


def _stained(img: Array, rng: random.Random) -> Array:
    """Coffee-cup rings and a faint tea splash: translucent, so text underneath stays legible."""
    h, w = img.shape[:2]
    overlay = img.astype(np.float32)
    for _ in range(rng.randint(1, 3)):
        mask = np.zeros((h, w), np.float32)
        center = (rng.randint(0, w), rng.randint(0, h))
        r = rng.randint(int(0.06 * w), int(0.12 * w))
        cv2.circle(mask, center, r, 0.35, -1)
        cv2.circle(mask, center, r, 1.0, rng.randint(3, 8))
        mask = cv2.GaussianBlur(mask, (0, 0), rng.uniform(2, 5)) * rng.uniform(0.25, 0.45)
        stain = np.array([60, 120, 175], np.float32)  # brown in BGR
        overlay = overlay * (1 - mask[..., None]) + stain * mask[..., None]
    return _jpeg(_rotate(overlay.astype(np.uint8), rng.uniform(-1, 1)), rng.randint(75, 92))


def _low_light(img: Array, rng: random.Random) -> Array:
    img = Brightness(brightness_range=(0.55, 0.8), p=1)(img)
    img = LowLightNoise(num_photons_range=(80, 160), alpha_range=(0.8, 0.95), p=1)(img)
    return _jpeg(img, rng.randint(60, 85))


_FNS: dict[str, Callable[[Array, random.Random], Array]] = {
    "scan": _scan,
    "photocopy": _photocopy,
    "phone": _phone,
    "stained": _stained,
    "low_light": _low_light,
}


def pick_profile(seed: int) -> str:
    return random.Random(seed * 7919).choices(PROFILES, WEIGHTS)[0]


def augment(image: Image.Image, profile: str, seed: int) -> Image.Image:
    if profile == "clean":
        return image
    # augraphy draws from the global `random` and NumPy generators; pin both for determinism.
    random.seed(seed)
    np.random.seed(seed % 2**32)
    bgr = cv2.cvtColor(np.asarray(image.convert("RGB")), cv2.COLOR_RGB2BGR)
    out = _FNS[profile](bgr, random.Random(seed))
    return Image.fromarray(cv2.cvtColor(out, cv2.COLOR_BGR2RGB))


def to_jpeg_bytes(image: Image.Image, quality: int = 90) -> bytes:
    buf = io.BytesIO()
    image.save(buf, "JPEG", quality=quality)
    return buf.getvalue()
