"""Pembayaran: Midtrans sandbox atau simulasi. Alamat produksi sengaja tidak ada."""
import logging

import httpx

from ..config import Settings
from ..db import Database, new_id
from .ai import UserError

log = logging.getLogger(__name__)
SNAP = "https://app.sandbox.midtrans.com/snap/v1/transactions"
STATUS = "https://api.sandbox.midtrans.com/v2/{}/status"


class Payments:
    def __init__(self, settings: Settings, db: Database):
        self.s, self.db = settings, db

    @property
    def live(self) -> bool:
        return bool(self.s.midtrans_server_key)

    def entitled(self, user_id: str, session_id: str, feature: str) -> bool:
        if self.s.all_features_free:
            return True
        return self.db.one(
            "SELECT 1 AS ok FROM payments WHERE user_id=? AND session_id=? AND status='paid' AND product IN (?, 'bundle')",
            user_id, session_id, feature) is not None

    async def create(self, user_id: str, session_id: str, product: str) -> dict:
        amount = self.s.prices[product]
        payment_id, redirect = new_id(), ""
        if self.live:
            try:
                async with httpx.AsyncClient(timeout=20, auth=(self.s.midtrans_server_key, "")) as client:
                    r = await client.post(SNAP, json={
                        "transaction_details": {"order_id": payment_id, "gross_amount": amount}})
                    r.raise_for_status()
                    redirect = r.json()["redirect_url"]
            except (httpx.HTTPError, KeyError, ValueError) as exc:
                log.warning("Midtrans gagal: %s", type(exc).__name__)
                raise UserError("Midtrans sandbox tidak bisa dihubungi. Periksa server key lalu coba lagi.") from None
        self.db.insert("payments", id=payment_id, user_id=user_id, session_id=session_id, product=product,
                       amount=amount, status="pending", provider="midtrans" if self.live else "simulasi",
                       redirect_url=redirect)
        return self.db.one("SELECT * FROM payments WHERE id=?", payment_id)

    async def refresh(self, payment: dict) -> dict:
        """Status ditanyakan langsung ke Midtrans, bukan dipercaya dari browser."""
        if payment["provider"] != "midtrans" or payment["status"] != "pending" or not self.live:
            return payment
        try:
            async with httpx.AsyncClient(timeout=20, auth=(self.s.midtrans_server_key, "")) as client:
                data = (await client.get(STATUS.format(payment["id"]))).json()
            state = data.get("transaction_status")
            paid = state == "settlement" or (state == "capture" and data.get("fraud_status") == "accept")
            if paid and float(data.get("gross_amount", 0)) == payment["amount"]:
                self.db.update("payments", payment["id"], status="paid")
            elif state in ("deny", "cancel", "expire", "failure"):
                self.db.update("payments", payment["id"], status="failed")
        except (httpx.HTTPError, ValueError) as exc:
            log.warning("Status Midtrans gagal dibaca: %s", type(exc).__name__)
        return self.db.one("SELECT * FROM payments WHERE id=?", payment["id"])
