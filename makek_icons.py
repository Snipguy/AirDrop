from PIL import Image, ImageDraw
import os

os.makedirs("static/icons", exist_ok=True)
for size in (192, 512):
    img = Image.new("RGB", (size, size), "#121212")
    d = ImageDraw.Draw(img)
    pad = size // 6
    d.ellipse([pad, pad, size - pad, size - pad], fill="#00c853")
    c = size // 2
    w = size // 10
    d.polygon([(c, size * 0.28), (c - size * 0.17, size * 0.48), (c + size * 0.17, size * 0.48)], fill="white")
    d.rectangle([c - w // 2, size * 0.46, c + w // 2, size * 0.70], fill="white")
    img.save(f"static/icons/icon-{size}.png")
print("icons created")