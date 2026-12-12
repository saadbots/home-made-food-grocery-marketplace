from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from .models import AccountProfile, ChefProfile, CustomerProfile

User = get_user_model()


def normalized_email(value):
    return value.strip().casefold()


class RegistrationSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    phone = serializers.CharField(max_length=30, required=False, allow_blank=True)

    role = None

    def validate_email(self, value):
        email = normalized_email(value)
        if User.objects.filter(username__iexact=email).exists() or User.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return email

    def validate(self, attrs):
        name = attrs.get("name", "").strip()
        if not name:
            raise serializers.ValidationError({"name": "Enter your name."})
        attrs["name"] = name
        email = attrs.get("email", "")
        try:
            validate_password(attrs["password"], user=User(username=email, email=email, first_name=name))
        except DjangoValidationError as error:
            raise serializers.ValidationError(error.messages) from error
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        name = validated_data["name"].strip()
        email = validated_data["email"]
        user = User.objects.create_user(
            username=email, email=email, password=validated_data["password"],
            first_name=name[:150],
        )
        account = AccountProfile.objects.create(user=user, role=self.role)
        if self.role == AccountProfile.Role.CUSTOMER:
            CustomerProfile.objects.create(account=account, phone=validated_data.get("phone", ""))
        else:
            ChefProfile.objects.create(account=account)
        return user


class CustomerRegistrationSerializer(RegistrationSerializer):
    role = AccountProfile.Role.CUSTOMER


class ChefRegistrationSerializer(RegistrationSerializer):
    role = AccountProfile.Role.CHEF


class EmailTokenObtainPairSerializer(TokenObtainPairSerializer):
    username_field = "email"
    email = serializers.EmailField()

    def validate(self, attrs):
        email = normalized_email(attrs["email"])
        user = authenticate(request=self.context.get("request"), username=email, password=attrs["password"])
        if user is None:
            raise serializers.ValidationError("Invalid email or password.", code="authorization")
        profile = getattr(user, "account_profile", None)
        if profile is None:
            raise serializers.ValidationError("This account is not configured for panel access.", code="authorization")
        refresh = self.get_token(user)
        refresh["role"] = profile.role
        if profile.role == AccountProfile.Role.CHEF:
            refresh["approval_status"] = profile.chef.approval_status
        return {"access": str(refresh.access_token), "refresh": str(refresh)}


class DemoLoginSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=[AccountProfile.Role.CUSTOMER, AccountProfile.Role.CHEF])
