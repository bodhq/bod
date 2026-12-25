from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID

from bod_core.access.repository import AccessRepository
from bod_core.access.service import AccessContext, AccessService
from bod_core.auth.models import AuthSession
from bod_core.auth.rate_limit import LoginAttemptLimiter, LoginRateLimitExceeded
from bod_core.auth.repository import AuthSessionRepository
from bod_core.config import settings
from bod_core.security import DUMMY_PASSWORD_HASH, hash_session_token, verify_password
from bod_core.users.models import User, utcnow
from bod_core.users.repository import UserRepository
from bod_core.validation import canonical_username


def as_utc(value: datetime) -> datetime:
    # Kompatibilita se staršími záznamy bez timezone.
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)

    return value.astimezone(UTC)


@dataclass(frozen=True)
class LoginResult:
    browser_token: str
    session_token: str
    context: AccessContext


@dataclass(frozen=True)
class AuthenticatedUser:
    session_was_refreshed: bool
    context: AccessContext


class SecondFactorRequired(Exception):
    pass


class AuthService:
    def __init__(
        self,
        users: UserRepository,
        sessions: AuthSessionRepository,
        login_limiter: LoginAttemptLimiter,
    ) -> None:
        self.users = users
        self.sessions = sessions
        self.login_limiter = login_limiter
        self.access = AccessService(AccessRepository(users.db))

    def login(
        self,
        username: str,
        password: str,
        client_ip: str,
        user_agent: str | None,
        otp: str | None = None,
        recovery_code: str | None = None,
        browser: str | None = None,
    ) -> LoginResult | None:
        normalized_username = canonical_username(username)
        self.login_limiter.assert_allowed(normalized_username, client_ip)
        # Reset/deaktivace zamyká stejný účet. Souběžný login nesmí vydat
        # relaci ověřenou proti starému heslu. Jiné účty se neblokují.
        user = self.users.get_by_username(normalized_username, lock=True)
        valid_password = verify_password(
            password, user.hashed_password if user else DUMMY_PASSWORD_HASH
        )

        if (
            user is None
            or not user.is_active
            or user.activation_pending
            or not valid_password
        ):
            if self.login_limiter.record_failed_attempt(
                normalized_username,
                client_ip,
            ):
                raise LoginRateLimitExceeded
            return None

        from .mfa import verify_factor

        if not verify_factor(self.users.db, user.id, otp, recovery_code):
            if otp is None and recovery_code is None:
                raise SecondFactorRequired
            if self.login_limiter.record_failed_attempt(normalized_username, client_ip):
                raise LoginRateLimitExceeded
            return None

        self.login_limiter.reset_failed_attempts(
            normalized_username,
            client_ip,
        )

        from .history import record_login

        raw_token, context = self.access.new_session(user, client_ip, user_agent)
        browser_token = record_login(self.access, context, "password", browser)
        self.access.repo.commit()

        return LoginResult(
            browser_token=browser_token,
            session_token=raw_token,
            context=context,
        )

    def authenticate_session(
        self,
        raw_token: str,
        *,
        refresh: bool = True,
    ) -> AuthenticatedUser | None:
        token_hash = hash_session_token(raw_token)

        auth_session = self.sessions.get_by_token_hash(token_hash)

        if auth_session is None:
            return None

        now = utcnow()

        if as_utc(auth_session.expires_at) <= now:
            self.sessions.delete(auth_session)
            self.sessions.db.commit()
            return None

        user = self.users.get_by_id(auth_session.user_id)

        if user is None or not user.is_active:
            self.sessions.delete(auth_session)
            self.sessions.db.commit()
            return None

        refresh_threshold = timedelta(days=settings.session_refresh_threshold_days)

        session_was_refreshed = False

        if refresh and as_utc(auth_session.expires_at) - now <= refresh_threshold:
            auth_session.expires_at = now + timedelta(days=settings.session_idle_days)
            session_was_refreshed = True

        activity_due = now - as_utc(auth_session.last_seen_at) >= timedelta(
            seconds=settings.session_activity_interval_seconds
        )
        if activity_due or session_was_refreshed:
            auth_session.last_seen_at = now
            self.sessions.save(auth_session)
            self.sessions.db.commit()

        return AuthenticatedUser(
            session_was_refreshed=session_was_refreshed,
            context=self.access.context(user, auth_session),
        )

    def logout(self, raw_token: str | None) -> None:
        if raw_token is None:
            return

        token_hash = hash_session_token(raw_token)
        auth_session = self.sessions.get_by_token_hash(token_hash)

        if auth_session is not None:
            self.sessions.delete(auth_session)
            self.sessions.db.commit()

    def get_user_sessions(self, user: User) -> list[AuthSession]:
        return self.sessions.get_active_for_user(user.id, utcnow())

    def revoke_user_session(
        self,
        user: User,
        session_id: UUID,
    ) -> bool:
        auth_session = self.sessions.get_by_id_and_user_id(
            session_id,
            user.id,
        )

        if auth_session is None:
            return False

        self.sessions.delete(auth_session)
        self.sessions.db.commit()
        return True


class SessionCleanupService:
    def __init__(
        self,
        sessions: AuthSessionRepository,
    ) -> None:
        self.sessions = sessions

    def remove_expired_sessions(self) -> int:
        deleted = self.sessions.delete_expired(utcnow())
        self.sessions.db.commit()
        return deleted
