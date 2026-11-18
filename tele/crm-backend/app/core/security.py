"""Security utilities for authentication and authorization."""
from datetime import datetime, timedelta, timezone
from typing import Any

from jose import JWTError, jwt
from passlib.context import CryptContext
from pydantic import BaseModel

from app.config import get_settings

settings = get_settings()

# Password hashing context
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


class TokenData(BaseModel):
    """JWT token payload data."""
    sub: str  # staff ID
    email: str
    role: str
    exp: datetime | None = None


class PasswordService:
    """Service for password hashing and verification."""

    @staticmethod
    def hash_password(password: str) -> str:
        """Hash a plain text password."""
        return pwd_context.hash(password)

    @staticmethod
    def verify_password(plain_password: str, hashed_password: str) -> bool:
        """Verify a password against its hash."""
        return pwd_context.verify(plain_password, hashed_password)


class JWTService:
    """Service for JWT token creation and validation."""

    @staticmethod
    def create_access_token(
        staff_id: str,
        email: str,
        role: str,
        expires_delta: timedelta | None = None
    ) -> str:
        """Create a new JWT access token."""
        if expires_delta:
            expire = datetime.now(timezone.utc) + expires_delta
        else:
            expire = datetime.now(timezone.utc) + timedelta(
                minutes=settings.jwt_access_token_expire_minutes
            )

        to_encode: dict[str, Any] = {
            "sub": staff_id,
            "email": email,
            "role": role,
            "exp": expire,
            "type": "access"
        }

        encoded_jwt = jwt.encode(
            to_encode,
            settings.jwt_secret_key,
            algorithm=settings.jwt_algorithm
        )
        return encoded_jwt

    @staticmethod
    def decode_token(token: str) -> TokenData | None:
        """Decode and validate a JWT token."""
        try:
            payload = jwt.decode(
                token,
                settings.jwt_secret_key,
                algorithms=[settings.jwt_algorithm]
            )
            return TokenData(
                sub=payload.get("sub"),
                email=payload.get("email"),
                role=payload.get("role"),
                exp=datetime.fromtimestamp(payload.get("exp"), tz=timezone.utc)
            )
        except JWTError:
            return None

    @staticmethod
    def verify_token(token: str) -> bool:
        """Verify if a token is valid."""
        return JWTService.decode_token(token) is not None


# Convenience instances
password_service = PasswordService()
jwt_service = JWTService()
