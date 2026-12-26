import logging
from datetime import UTC, datetime
from enum import StrEnum
from typing import Any, cast
from uuid import uuid4

from fastapi import Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)


class ErrorCode(StrEnum):
    AUTH_INVALID_CREDENTIALS = "AUTH_INVALID_CREDENTIALS"
    AUTH_UNAUTHENTICATED = "AUTH_UNAUTHENTICATED"
    AUTH_ACCOUNT_LOCKED = "AUTH_ACCOUNT_LOCKED"
    AUTH_LOGIN_UNAVAILABLE = "AUTH_LOGIN_UNAVAILABLE"
    AUTH_SESSION_NOT_FOUND = "AUTH_SESSION_NOT_FOUND"
    AUTH_FORBIDDEN = "AUTH_FORBIDDEN"
    AUTH_PASSWORD_CHANGE_REQUIRED = "AUTH_PASSWORD_CHANGE_REQUIRED"  # nosec B105

    RESOURCE_NOT_FOUND = "RESOURCE_NOT_FOUND"
    RESOURCE_CONFLICT = "RESOURCE_CONFLICT"

    VALIDATION_ERROR = "VALIDATION_ERROR"
    DATABASE_UNAVAILABLE = "DATABASE_UNAVAILABLE"
    MEDIA_FILE_TOO_LARGE = "MEDIA_FILE_TOO_LARGE"
    MEDIA_UNSUPPORTED_TYPE = "MEDIA_UNSUPPORTED_TYPE"
    MEDIA_UNSAFE_ARCHIVE = "MEDIA_UNSAFE_ARCHIVE"
    MEDIA_SCAN_REJECTED = "MEDIA_SCAN_REJECTED"
    MEDIA_SCAN_UNAVAILABLE = "MEDIA_SCAN_UNAVAILABLE"
    MEDIA_UNAVAILABLE = "MEDIA_UNAVAILABLE"
    INTERNAL_SERVER_ERROR = "INTERNAL_SERVER_ERROR"


class ValidationIssue(BaseModel):
    location: list[str | int]
    message: str | None = None
    type: str
    parameters: dict[str, int | float] = Field(default_factory=dict)


class ErrorDetail(BaseModel):
    code: ErrorCode
    message: str | None = Field(
        default=None,
        description=(
            "Při hlavičce X-Error-Format: structured se vynechá, "
            "pokud má chyba strukturovaný důvod nebo jde o validaci."
        ),
    )
    details: list[ValidationIssue] | None = None
    reason: str | None = None
    context: dict[str, Any] | None = None


class ErrorResponse(BaseModel):
    error: ErrorDetail


class AppException(Exception):
    def __init__(
        self,
        status_code: int,
        code: ErrorCode,
        message: str,
        *,
        reason: str | None = None,
        context: dict[str, Any] | None = None,
    ) -> None:
        self.status_code = status_code
        self.code = code
        self.message = message
        self.reason = reason
        self.context = context


class InvalidCredentialsException(AppException):
    def __init__(self) -> None:
        super().__init__(
            status.HTTP_401_UNAUTHORIZED,
            ErrorCode.AUTH_INVALID_CREDENTIALS,
            "Invalid username or password",
        )


class UnauthenticatedException(AppException):
    def __init__(self) -> None:
        super().__init__(
            status.HTTP_401_UNAUTHORIZED,
            ErrorCode.AUTH_UNAUTHENTICATED,
            "Authentication is required",
        )


class AccountLockedException(AppException):
    def __init__(self) -> None:
        super().__init__(
            status.HTTP_429_TOO_MANY_REQUESTS,
            ErrorCode.AUTH_ACCOUNT_LOCKED,
            "Too many login attempts. Try again later.",
        )


class LoginUnavailableException(AppException):
    def __init__(self) -> None:
        super().__init__(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            ErrorCode.AUTH_LOGIN_UNAVAILABLE,
            "Login is temporarily unavailable.",
        )


class SessionNotFoundException(AppException):
    def __init__(self) -> None:
        super().__init__(
            status.HTTP_404_NOT_FOUND,
            ErrorCode.AUTH_SESSION_NOT_FOUND,
            "Session not found",
        )


class NotFoundException(AppException):
    """Compatibility exception for modules that return a missing resource."""

    def __init__(self, message: str = "Resource not found") -> None:
        super().__init__(
            status.HTTP_404_NOT_FOUND,
            ErrorCode.RESOURCE_NOT_FOUND,
            message,
        )


def error_response(
    status_code: int,
    code: ErrorCode,
    message: str,
    details: list[ValidationIssue] | None = None,
    *,
    reason: str | None = None,
    context: dict[str, Any] | None = None,
    structured_only: bool = False,
) -> JSONResponse:
    if structured_only:
        details = (
            [item.model_copy(update={"message": None}) for item in details]
            if details
            else details
        )
    body = ErrorResponse(
        error=ErrorDetail(
            code=code,
            message=None if structured_only else message,
            details=details,
            reason=reason,
            context=context,
        )
    )

    return JSONResponse(
        status_code=status_code,
        content=body.model_dump(mode="json", exclude_none=True),
        headers={"Cache-Control": "no-store", "Vary": "X-Error-Format"},
    )


async def app_exception_handler(
    request: Request,
    exc: Exception,
) -> JSONResponse:
    app_exception = cast(AppException, exc)

    return error_response(
        app_exception.status_code,
        app_exception.code,
        app_exception.message,
        reason=app_exception.reason,
        context=app_exception.context,
        structured_only=(
            request.headers.get("X-Error-Format", "").lower() == "structured"
            and app_exception.reason is not None
        ),
    )


async def validation_exception_handler(
    request: Request,
    exc: Exception,
) -> JSONResponse:
    validation_error = cast(RequestValidationError, exc)
    # vstup ani libovolny kontext neposilame, mohou obsahovat citlive udaje
    numeric_parameters = {
        "min_length",
        "max_length",
        "ge",
        "gt",
        "le",
        "lt",
        "multiple_of",
        "max_digits",
        "decimal_places",
        "whole_digits",
    }
    details = [
        ValidationIssue(
            location=list(issue["loc"]),
            message=issue["msg"],
            type=issue["type"],
            parameters={
                key: value
                for key, value in (issue.get("ctx") or {}).items()
                if key in numeric_parameters and type(value) in (int, float)
            },
        )
        for issue in validation_error.errors()
    ]
    return error_response(
        status.HTTP_422_UNPROCESSABLE_CONTENT,
        ErrorCode.VALIDATION_ERROR,
        "Request validation failed",
        details=details,
        structured_only=request.headers.get("X-Error-Format", "").lower()
        == "structured",
    )


def server_failure(request: Request, response: JSONResponse) -> JSONResponse:
    # Log server-owned identifiers only. Never copy client input or exceptions.
    request_id = uuid4().hex
    operation = getattr(request.scope.get("route"), "name", "unmatched")
    logger.error(
        "%s service=api operation=%s status=%d request_id=%s",
        datetime.now(UTC).isoformat(),
        operation,
        response.status_code,
        request_id,
    )
    response.headers["X-Request-ID"] = request_id
    return response


async def database_exception_handler(
    request: Request,
    exc: Exception,
) -> JSONResponse:
    return server_failure(
        request,
        error_response(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            ErrorCode.DATABASE_UNAVAILABLE,
            "The service is temporarily unavailable.",
        ),
    )


async def unexpected_exception_handler(
    request: Request,
    exc: Exception,
) -> JSONResponse:
    return server_failure(
        request,
        error_response(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            ErrorCode.INTERNAL_SERVER_ERROR,
            "An unexpected error occurred.",
        ),
    )
