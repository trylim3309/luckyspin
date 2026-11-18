"""Encryption utilities for sensitive data."""
import base64
import os
from cryptography.fernet import Fernet
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

from app.config import get_settings


def get_encryption_key() -> bytes:
    """Get or generate encryption key."""
    settings = get_settings()
    key = settings.encryption_key

    # If it's already a valid Fernet key, use it directly
    try:
        return key.encode() if isinstance(key, str) else key
    except Exception:
        pass

    # Otherwise derive a key from the string
    return derive_key(key)


def derive_key(password: str) -> bytes:
    """Derive a Fernet-compatible key from password."""
    # Use a fixed salt - in production this could be stored separately
    salt = b"tele_crm_salt_v1"
    kdf = PBKDF2HMAC(
        algorithm=hashes.SHA256(),
        length=32,
        salt=salt,
        iterations=100000,
    )
    key = base64.urlsafe_b64encode(kdf.derive(password.encode()))
    return key


class EncryptionService:
    """Service for encrypting and decrypting sensitive data."""

    def __init__(self):
        self._fernet: Fernet | None = None

    @property
    def fernet(self) -> Fernet:
        """Get or create Fernet instance."""
        if self._fernet is None:
            self._fernet = Fernet(get_encryption_key())
        return self._fernet

    def encrypt(self, data: str) -> str:
        """Encrypt a string and return base64-encoded ciphertext."""
        if not data:
            return ""
        encrypted = self.fernet.encrypt(data.encode())
        return encrypted.decode()

    def decrypt(self, encrypted_data: str) -> str:
        """Decrypt base64-encoded ciphertext and return plaintext."""
        if not encrypted_data:
            return ""
        decrypted = self.fernet.decrypt(encrypted_data.encode())
        return decrypted.decode()


# Singleton instance
encryption_service = EncryptionService()


def encrypt_data(data: str) -> str:
    """Convenience function for encryption."""
    return encryption_service.encrypt(data)


def decrypt_data(encrypted_data: str) -> str:
    """Convenience function for decryption."""
    return encryption_service.decrypt(encrypted_data)
