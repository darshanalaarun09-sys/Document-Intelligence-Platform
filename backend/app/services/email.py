from __future__ import annotations

import logging
import smtplib
from email.message import EmailMessage
from typing import Protocol

logger = logging.getLogger("docai.email")


class EmailSender(Protocol):
    def send(self, to_email: str, subject: str, body: str) -> None: ...


class ConsoleEmailSender:
    """Development sender that prints email contents to the server log."""

    def send(self, to_email: str, subject: str, body: str) -> None:
        logger.info("[EMAIL -> %s] Subject: %s\n%s", to_email, subject, body)


class SMTPEmailSender:
    def __init__(
        self,
        host: str,
        port: int = 587,
        username: str = "",
        password: str = "",
        sender: str = "noreply@docai.local",
        use_tls: bool = True,
    ) -> None:
        self.host = host
        self.port = port
        self.username = username
        self.password = password
        self.sender = sender
        self.use_tls = use_tls

    def send(self, to_email: str, subject: str, body: str) -> None:
        msg = EmailMessage()
        msg["From"] = self.sender
        msg["To"] = to_email
        msg["Subject"] = subject
        msg.set_content(body)
        with smtplib.SMTP(self.host, self.port, timeout=15) as smtp:
            if self.use_tls:
                smtp.starttls()
            if self.username:
                smtp.login(self.username, self.password)
            smtp.send_message(msg)
