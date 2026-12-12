import os

from django.conf import settings
from django.contrib.auth import get_user_model
from rest_framework import generics, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from .auth_serializers import (
    ChefRegistrationSerializer, CustomerRegistrationSerializer,
    DemoLoginSerializer, EmailTokenObtainPairSerializer,
)
from .models import AccountProfile

User = get_user_model()
COOKIE_NAME = "home_food_refresh"


def _cookie_kwargs():
    return {"httponly": True, "secure": not settings.DEBUG, "samesite": "Lax", "path": "/api/auth/"}


def _origin_allowed(request):
    origin = request.headers.get("Origin")
    return origin in settings.CORS_ALLOWED_ORIGINS if origin else True


def _issue_response(user, request, status_code=status.HTTP_200_OK):
    refresh = RefreshToken.for_user(user)
    profile = user.account_profile
    refresh["role"] = profile.role
    if profile.role == AccountProfile.Role.CHEF:
        refresh["approval_status"] = profile.chef.approval_status
    response = Response({"access": str(refresh.access_token), "user": _user_payload(user)}, status=status_code)
    response.set_cookie(COOKIE_NAME, str(refresh), max_age=int(settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"].total_seconds()), **_cookie_kwargs())
    return response


def _user_payload(user):
    profile = user.account_profile
    result = {"id": user.pk, "name": user.get_full_name() or user.email, "email": user.email, "role": profile.role}
    if profile.role == AccountProfile.Role.CHEF:
        result["approval_status"] = profile.chef.approval_status
    return result


class CustomerRegistrationView(generics.CreateAPIView):
    serializer_class = CustomerRegistrationSerializer
    permission_classes = [AllowAny]

    def create(self, request, *args, **kwargs):
        if not _origin_allowed(request):
            return Response({"detail": "Origin is not allowed."}, status=status.HTTP_403_FORBIDDEN)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        response = _issue_response(user, request, status.HTTP_201_CREATED)
        response.data["user"] = _user_payload(user)
        return response


class ChefRegistrationView(CustomerRegistrationView):
    serializer_class = ChefRegistrationSerializer


class LoginView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        if not _origin_allowed(request):
            return Response({"detail": "Origin is not allowed."}, status=status.HTTP_403_FORBIDDEN)
        serializer = EmailTokenObtainPairSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        email = request.data.get("email", "").strip().casefold()
        user = User.objects.get(username__iexact=email)
        response = Response({"access": serializer.validated_data["access"], "user": _user_payload(user)})
        response.set_cookie(COOKIE_NAME, serializer.validated_data["refresh"], max_age=int(settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"].total_seconds()), **_cookie_kwargs())
        return response


class RefreshView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        if not _origin_allowed(request):
            return Response({"detail": "Origin is not allowed."}, status=status.HTTP_403_FORBIDDEN)
        token = request.COOKIES.get(COOKIE_NAME)
        if not token:
            return Response({"detail": "Refresh session is missing."}, status=status.HTTP_401_UNAUTHORIZED)
        try:
            old_refresh = RefreshToken(token)
            user = User.objects.get(pk=old_refresh["user_id"], is_active=True)
            profile = user.account_profile
            old_refresh.blacklist()
            refresh = RefreshToken.for_user(user)
            refresh["role"] = profile.role
            response = Response({"access": str(refresh.access_token), "user": _user_payload(user)})
            response.set_cookie(COOKIE_NAME, str(refresh), max_age=int(settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"].total_seconds()), **_cookie_kwargs())
            return response
        except (TokenError, User.DoesNotExist, KeyError, AttributeError):
            return Response({"detail": "Refresh session is invalid or expired."}, status=status.HTTP_401_UNAUTHORIZED)


class LogoutView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        if not _origin_allowed(request):
            return Response({"detail": "Origin is not allowed."}, status=status.HTTP_403_FORBIDDEN)
        raw = request.COOKIES.get(COOKIE_NAME)
        if raw:
            try:
                RefreshToken(raw).blacklist()
            except TokenError:
                pass
        response = Response(status=status.HTTP_204_NO_CONTENT)
        response.delete_cookie(COOKIE_NAME, path="/api/auth/", samesite="Lax")
        return response


class CurrentUserView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not hasattr(request.user, "account_profile"):
            return Response({"detail": "This account has no Customer or Chef role."}, status=status.HTTP_403_FORBIDDEN)
        return Response(_user_payload(request.user))


def demo_enabled():
    environment = os.getenv("ENVIRONMENT", "").casefold()
    return settings.DEBUG and environment in {"development", "local"} and os.getenv("DEMO_LOGIN_ENABLED", "false").casefold() == "true"


class DemoAvailabilityView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        if not demo_enabled():
            return Response(status=status.HTTP_404_NOT_FOUND)
        return Response({"enabled": True, "roles": ["customer", "chef"]})


class DemoLoginView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        if not demo_enabled():
            return Response(status=status.HTTP_404_NOT_FOUND)
        if not _origin_allowed(request):
            return Response({"detail": "Origin is not allowed."}, status=status.HTTP_403_FORBIDDEN)
        serializer = DemoLoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = f"demo.{serializer.validated_data['role']}@example.test"
        try:
            user = User.objects.get(username=email, is_active=True)
        except User.DoesNotExist:
            return Response({"detail": "Demo account is not configured."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        return _issue_response(user, request)
