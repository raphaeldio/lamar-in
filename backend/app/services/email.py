"""Pengiriman lamaran: Gmail milik pengguna, atau kotak keluar simulasi."""
import base64
import hashlib
import logging
import secrets
import time
from dataclasses import dataclass
from email.message import EmailMessage
from urllib.parse import urlencode

import httpx
from cryptography.fernet import Fernet, InvalidToken

from ..config import Settings
from ..db import Database

log = logging.getLogger(__name__)
SCOPES = "openid email https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly"
API = "https://gmail.googleapis.com/gmail/v1/users/me"
TOKEN_URL = "https://oauth2.googleapis.com/token"


class SendRejected(Exception):
    """Pasti tidak terkirim; aman untuk dicoba lagi."""


class SendUncertain(Exception):
    """Tidak diketahui apakah terkirim; jangan dikirim ulang otomatis."""


@dataclass
class Sent:
    provider: str
    message_ref: str
    thread_ref: str
    note: str = ""


@dataclass
class Incoming:
    external_id: str
    sender: str
    subject: str
    body: str


class SimulatedEmail:
    name = "simulasi"

    def __init__(self, settings: Settings):
        self.s = settings

    async def send(self, user_id: str, app: dict, attachments: list[dict]) -> Sent:
        ref = f"sim-{app['id']}"
        return Sent(self.name, ref, ref)

    async def fetch(self, user_id: str, app: dict) -> list[Incoming]:
        """Balasan HR muncul bertahap, ditentukan oleh id lamaran supaya konsisten."""
        seed = int(hashlib.sha256(app["id"].encode()).hexdigest(), 16)
        elapsed = time.time() - (app["sent_at"] or time.time())
        first = self.s.sim_reply_min + (seed % 1000) / 1000 * max(self.s.sim_reply_max - self.s.sim_reply_min, 0)
        job = app["job"]
        out = []
        if elapsed >= first:
            out.append(Incoming(f"{app['id']}-1", job["email"], f"Lamaran {job['title']}",
                                f"Terima kasih. Lamaran Anda untuk posisi {job['title']} telah kami terima dan sedang ditinjau."))
        outcome = (seed // 1000) % 5
        if elapsed >= first * 2 and outcome != 4:  # sebagian perusahaan memang tidak membalas lagi
            subject, body = [
                ("Undangan wawancara", "Kami mengundang Anda mengikuti wawancara daring hari Selasa pukul 10.00 WIB. "
                                       "Mohon konfirmasi kehadiran."),
                ("Tahap berikutnya", "Silakan kerjakan studi kasus terlampir, paling lambat hari Jumat pukul 17.00 WIB."),
                ("Undangan wawancara", "Kami ingin mengenal Anda lewat wawancara hari Kamis pukul 14.00 WIB."),
                ("Hasil seleksi", "Terima kasih atas minat Anda. Saat ini kami belum dapat melanjutkan lamaran Anda."),
            ][outcome]
            out.append(Incoming(f"{app['id']}-2", job["email"], f"{subject} - {job['title']}", body))
        return out


class GmailEmail:
    name = "gmail"

    def __init__(self, settings: Settings, db: Database):
        self.s, self.db = settings, db
        key_path = settings.var_dir / "secret.key"
        key_path.parent.mkdir(parents=True, exist_ok=True)
        if not key_path.exists():
            key_path.write_bytes(Fernet.generate_key())
        self._fernet = Fernet(key_path.read_bytes())
        self._access: dict[str, tuple[str, float]] = {}

    @property
    def redirect_uri(self) -> str:
        return f"{self.s.backend_url}/api/gmail/callback"

    # ---- OAuth ----
    def connect_url(self, user_id: str) -> str:
        state = secrets.token_urlsafe(32)
        self.db.execute("DELETE FROM oauth_states WHERE created < ?", time.time() - 600)
        self.db.insert("oauth_states", state_hash=hashlib.sha256(state.encode()).hexdigest(), user_id=user_id)
        return "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode({
            "client_id": self.s.google_client_id, "redirect_uri": self.redirect_uri, "response_type": "code",
            "scope": SCOPES, "access_type": "offline", "prompt": "consent", "state": state})

    async def finish(self, state: str, code: str) -> bool:
        hashed = hashlib.sha256(state.encode()).hexdigest()
        row = self.db.one("SELECT * FROM oauth_states WHERE state_hash=?", hashed)
        self.db.execute("DELETE FROM oauth_states WHERE state_hash=?", hashed)
        if not row or row["created"] < time.time() - 600:
            return False
        try:
            async with httpx.AsyncClient(timeout=20) as client:
                r = await client.post(TOKEN_URL, data={
                    "code": code, "client_id": self.s.google_client_id, "client_secret": self.s.google_client_secret,
                    "redirect_uri": self.redirect_uri, "grant_type": "authorization_code"})
                token = r.json()
                granted = token.get("scope", "")
                if "refresh_token" not in token or "gmail.send" not in granted or "gmail.readonly" not in granted:
                    return False
                me = await client.get(f"{API}/profile", headers={"Authorization": f"Bearer {token['access_token']}"})
                me.raise_for_status()
        except (httpx.HTTPError, ValueError) as exc:
            log.warning("OAuth Google gagal: %s", type(exc).__name__)
            return False
        self.db.execute("INSERT OR REPLACE INTO gmail_accounts(user_id, email, token) VALUES(?,?,?)",
                        row["user_id"], me.json()["emailAddress"], self._fernet.encrypt(token["refresh_token"].encode()))
        self._access.pop(row["user_id"], None)
        return True

    def account(self, user_id: str) -> dict | None:
        return self.db.one("SELECT user_id, email, token FROM gmail_accounts WHERE user_id=?", user_id)

    async def disconnect(self, user_id: str) -> None:
        account = self.account(user_id)
        self.db.execute("DELETE FROM gmail_accounts WHERE user_id=?", user_id)
        self._access.pop(user_id, None)
        if account:
            try:
                token = self._fernet.decrypt(account["token"]).decode()
                async with httpx.AsyncClient(timeout=10) as client:
                    await client.post("https://oauth2.googleapis.com/revoke", data={"token": token})
            except (httpx.HTTPError, InvalidToken):
                log.warning("Pencabutan token Google gagal; token lokal sudah dihapus")

    async def _token(self, client: httpx.AsyncClient, user_id: str) -> str:
        cached = self._access.get(user_id)
        if cached and cached[1] > time.time() + 60:
            return cached[0]
        account = self.account(user_id)
        if not account:
            raise SendRejected("Gmail belum tersambung.")
        try:
            r = await client.post(TOKEN_URL, data={
                "refresh_token": self._fernet.decrypt(account["token"]).decode(), "client_id": self.s.google_client_id,
                "client_secret": self.s.google_client_secret, "grant_type": "refresh_token"})
        except InvalidToken:
            raise SendRejected("Sambungan Gmail tidak valid. Sambungkan ulang di Pengaturan.") from None
        except httpx.HTTPError:
            raise SendRejected("Google tidak bisa dihubungi.") from None
        if r.status_code != 200:
            raise SendRejected("Izin Gmail kedaluwarsa. Sambungkan ulang di Pengaturan.")
        data = r.json()
        self._access[user_id] = (data["access_token"], time.time() + data.get("expires_in", 3600))
        return data["access_token"]

    # ---- Kirim dan baca ----
    def compose(self, sender: str, app: dict, attachments: list[dict]) -> tuple[EmailMessage, str]:
        """Selama mode demo, alamat perusahaan tidak pernah dipakai sebagai tujuan."""
        target, note = app["job"]["email"], ""
        if self.s.demo_mode:
            if not self.s.email_override_to:
                raise SendRejected("Gmail belum siap: isi EMAIL_OVERRIDE_TO selama mode demo.")
            target, note = self.s.email_override_to, "Mode demo: email dialihkan ke alamat uji, bukan ke perusahaan."
        msg = EmailMessage()
        msg["To"], msg["From"] = target, sender
        msg["Subject"] = " ".join(app["subject"].split())
        msg.set_content(app["body"])
        for a in attachments:
            main, sub = a["mime"].split("/")
            msg.add_attachment(a["data"], maintype=main, subtype=sub, filename=a["filename"])
        return msg, note

    async def send(self, user_id: str, app: dict, attachments: list[dict]) -> Sent:
        account = self.account(user_id)
        if not account:
            raise SendRejected("Gmail belum tersambung.")
        msg, note = self.compose(account["email"], app, attachments)
        raw = base64.urlsafe_b64encode(msg.as_bytes()).decode()
        async with httpx.AsyncClient(timeout=60) as client:
            token = await self._token(client, user_id)
            try:
                r = await client.post(f"{API}/messages/send", json={"raw": raw},
                                      headers={"Authorization": f"Bearer {token}"})
            except (httpx.ConnectError, httpx.ConnectTimeout):
                raise SendRejected("Gmail tidak bisa dihubungi.") from None
            except httpx.HTTPError:
                raise SendUncertain("Koneksi terputus saat mengirim. Periksa folder Terkirim di Gmail.") from None
        if r.status_code >= 500:
            raise SendUncertain("Gmail bermasalah saat mengirim. Periksa folder Terkirim di Gmail.")
        if r.status_code != 200:
            raise SendRejected(f"Gmail menolak pengiriman (kode {r.status_code}).")
        data = r.json()
        return Sent(self.name, data["id"], data["threadId"], note)

    async def fetch(self, user_id: str, app: dict) -> list[Incoming]:
        async with httpx.AsyncClient(timeout=30) as client:
            token = await self._token(client, user_id)
            r = await client.get(f"{API}/threads/{app['thread_ref']}", params={"format": "full"},
                                 headers={"Authorization": f"Bearer {token}"})
            r.raise_for_status()
        out = []
        for m in r.json().get("messages", []):
            # Kiriman pengguna sendiri bukan balasan, kecuali saat demo yang dialihkan ke alamat sendiri.
            if m["id"] == app["message_ref"] or ("SENT" in m.get("labelIds", []) and not self.s.demo_mode):
                continue
            headers = {h["name"].lower(): h["value"] for h in m["payload"].get("headers", [])}
            out.append(Incoming(f"gmail-{user_id}-{m['id']}", headers.get("from", "")[:200],
                                headers.get("subject", "")[:300], plain_text(m["payload"]) or m.get("snippet", "")))
        return out


def plain_text(payload: dict) -> str:
    if payload.get("mimeType") == "text/plain" and payload.get("body", {}).get("data"):
        data = payload["body"]["data"]
        return base64.urlsafe_b64decode(data + "=" * (-len(data) % 4)).decode("utf-8", "replace")[:10_000]
    for part in payload.get("parts", []):
        if text := plain_text(part):
            return text
    return ""
