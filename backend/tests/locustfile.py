import secrets
from locust import HttpUser, between, task


class SheSafeUser(HttpUser):
    """Simulates 200 concurrent users triggering SOS and sending location updates."""

    wait_time = between(0.5, 1.5)
    token: str = ""
    event_id: str = ""

    def on_start(self) -> None:
        random_digits = f"{secrets.randbelow(900000000) + 100000000}"
        phone = f"+919{random_digits}"
        res = self.client.post(
            "/register",
            json={
                "name": "Load Test User",
                "phone": phone,
                "language": "en",
            },
        )
        if res.status_code == 201:
            self.token = res.json()["token"]
            sos = self.client.post(
                "/sos",
                headers={"Authorization": f"Bearer {self.token}"},
                json={"lat": 28.6139, "lng": 77.2090, "is_test": True},
            )
            if sos.status_code == 201:
                self.event_id = sos.json()["event_id"]

    @task(1)
    def trigger_sos(self) -> None:
        if not self.token:
            return
        self.client.post(
            "/sos",
            headers={"Authorization": f"Bearer {self.token}"},
            json={"lat": 28.6139, "lng": 77.2090, "is_test": True},
        )

    @task(4)
    def send_location(self) -> None:
        if not self.token or not self.event_id:
            return
        self.client.post(
            f"/sos/{self.event_id}/location",
            headers={"Authorization": f"Bearer {self.token}"},
            json={"lat": 28.6142, "lng": 77.2093},
        )
