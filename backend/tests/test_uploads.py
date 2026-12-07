import io

from PIL import Image

from tests.conftest import API


def _photo(fmt="JPEG", size=(3000, 2000), mode="RGB"):
    buf = io.BytesIO()
    Image.new(mode, size, (200, 30, 30) if mode == "RGB" else (200, 30, 30, 120)).save(buf, format=fmt)
    return buf.getvalue()


def test_upload_photo_and_use_it_in_product(client, athlete):
    r = client.post(f"{API}/uploads/images", files={"file": ("IMG_0001.jpg", _photo(), "image/jpeg")}, headers=athlete)
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["url"].startswith("/uploads/products/") and body["url"].endswith(".jpg")
    assert max(body["width"], body["height"]) == 1600  # big phone photo is shrunk
    served = client.get(body["url"])
    assert served.status_code == 200 and served.headers["content-type"] == "image/jpeg"

    png = client.post(f"{API}/uploads/images", files={"file": ("logo.png", _photo("PNG", (200, 200), "RGBA"), "image/png")}, headers=athlete)
    assert png.status_code == 201 and png.json()["url"].endswith(".png")

    p = client.post(f"{API}/me/products", json={"name": "Перчатки с фото", "category": "combat", "price": 100, "stock": 1, "images": [body["url"]]}, headers=athlete)
    assert p.status_code == 201, p.text
    assert p.json()["images"] == [body["url"]]


def test_upload_rejects_non_images(client, athlete):
    bad = client.post(f"{API}/uploads/images", files={"file": ("virus.jpg", b"<script>alert(1)</script>", "image/jpeg")}, headers=athlete)
    assert bad.status_code == 400
    assert client.post(f"{API}/uploads/images", files={"file": ("x.jpg", _photo(), "image/jpeg")}).status_code == 401
