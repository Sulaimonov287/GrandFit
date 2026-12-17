from tests.conftest import API, email_code


def test_guest_sees_clubs_and_coaches(client, admin):
    clubs = client.get(f"{API}/public/clubs").json()
    slugs = {c["slug"] for c in clubs}
    assert "grandfit-arena" in slugs and "club-3" not in slugs  # suspended club is hidden
    arena = next(c for c in clubs if c["slug"] == "grandfit-arena")
    assert arena["coaches_count"] >= 1 and arena["directions"]

    coaches = client.get(f"{API}/public/coaches").json()
    assert coaches and all(set(c) >= {"full_name", "club", "directions"} for c in coaches)
    assert all("phone" not in c and "email" not in c for c in coaches)  # no private contacts
    mine = client.get(f"{API}/public/coaches", params={"club": "grandfit-arena"}).json()
    assert mine and all(c["club"]["slug"] == "grandfit-arena" for c in mine)

    # a club that is not approved yet is not public
    client.post(f"{API}/auth/register-club", json={"club_name": "Неодобренный клуб", "full_name": "Кто То", "email": "pending.club@test.app", "email_code": email_code(client, "pending.club@test.app"), "password": "secret1"})
    assert "Неодобренный клуб" not in {c["name"] for c in client.get(f"{API}/public/clubs").json()}


def test_guest_cannot_use_private_api(client):
    for url in ("/athletes", "/groups", "/coaches", "/sessions", "/me/orders", "/chat/threads"):
        assert client.get(f"{API}{url}").status_code == 401, url
