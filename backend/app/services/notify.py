"""WhatsApp Cloud API dan web push."""
import asyncio
import json
import logging
from urllib.parse import urlparse

import httpx
from cryptography.hazmat.primitives import serialization
from py_vapid import Vapid01, b64urlencode
from pywebpush import WebPushException, webpush

from ..config import Settings
from ..db import Database, new_id

log = logging.getLogger(__name__)
PUSH_HOSTS = ("fcm.googleapis.com", "push.services.mozilla.com", "notify.windows.com", "push.apple.com")


def allowed_push_endpoint(endpoint: str) -> bool:
    """Hanya layanan push browser, supaya server tidak bisa disuruh memanggil alamat lain."""
    try:
        url = urlparse(endpoint)
        host, port = url.hostname or "", url.port
    except ValueError:
        return False
    return url.scheme == "https" and port in (None, 443) and any(
        host == h or host.endswith("." + h) for h in PUSH_HOSTS)


class WhatsApp:
    def __init__(self, settings: Settings, db: Database):
        self.s, self.db = settings, db

    @property
    def live(self) -> bool:
        return bool(self.s.whatsapp_token and self.s.whatsapp_phone_number_id)

    def _payload(self, phone: str, body: str) -> dict:
        payload: dict = {"messaging_product": "whatsapp", "to": phone}
        if not self.s.whatsapp_template:
            return payload | {"type": "text", "text": {"body": body[:4000]}}
        parameter = {"type": "text", "text": " ".join(body.split())[:900]}
        return payload | {"type": "template", "template": {
            "name": self.s.whatsapp_template, "language": {"code": "id"},
            "components": [{"type": "body", "parameters": [parameter]}]}}

    async def send(self, user: dict, body: str) -> None:
        if not user["wa_opt_in"] or not user["phone"]:
            return
        status = "simulasi"
        if self.live:
            url = (f"https://graph.facebook.com/{self.s.whatsapp_api_version}/"
                   f"{self.s.whatsapp_phone_number_id}/messages")
            try:
                async with httpx.AsyncClient(timeout=20) as client:
                    r = await client.post(url, json=self._payload(user["phone"], body),
                                          headers={"Authorization": f"Bearer {self.s.whatsapp_token}"})
                status = "terkirim" if r.status_code == 200 else "gagal"
                if status == "gagal":
                    log.warning("WhatsApp menolak pesan: kode %s", r.status_code)
            except httpx.HTTPError as exc:
                log.warning("WhatsApp gagal: %s", type(exc).__name__)
                status = "gagal"
        self.db.insert("wa_messages", id=new_id(), user_id=user["id"], body=body, status=status)


class Push:
    def __init__(self, settings: Settings, db: Database):
        self.s, self.db = settings, db
        self._key_path = settings.var_dir / "vapid.pem"
        self._key_path.parent.mkdir(parents=True, exist_ok=True)
        if not self._key_path.exists():
            vapid = Vapid01()
            vapid.generate_keys()
            vapid.save_key(str(self._key_path))
        vapid = Vapid01.from_file(str(self._key_path))
        self.public_key = b64urlencode(vapid.public_key.public_bytes(
            serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint))

    async def send(self, user_id: str, title: str, body: str) -> None:
        data = json.dumps({"title": title, "body": body, "url": "/lacak"}, ensure_ascii=False)
        for sub in self.db.all("SELECT * FROM push_subs WHERE user_id=?", user_id):
            try:
                await asyncio.to_thread(webpush, sub["data"], data, vapid_private_key=str(self._key_path),
                                        vapid_claims={"sub": self.s.vapid_subject}, timeout=10)
            except WebPushException as exc:
                if exc.response is not None and exc.response.status_code in (404, 410):
                    self.db.execute("DELETE FROM push_subs WHERE endpoint=?", sub["endpoint"])
                else:
                    log.warning("Web push ditolak")
            except Exception as exc:
                log.warning("Web push gagal: %s", type(exc).__name__)
