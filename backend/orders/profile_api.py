from django.core.exceptions import ObjectDoesNotExist
from django.db import transaction
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import CustomerProfile
from .permissions import IsCustomer


class CustomerProfileSerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()
    email = serializers.SerializerMethodField()
    phone = serializers.CharField(required=False, allow_blank=True, max_length=30, trim_whitespace=True)
    dietary_preferences = serializers.CharField(required=False, allow_blank=True, max_length=2000, trim_whitespace=True)
    dietary_restrictions = serializers.CharField(required=False, allow_blank=True, max_length=2000, trim_whitespace=True)
    allergies = serializers.CharField(required=False, allow_blank=True, max_length=2000, trim_whitespace=True)
    health_conditions = serializers.CharField(required=False, allow_blank=True, max_length=2000, trim_whitespace=True)
    health_goals = serializers.CharField(required=False, allow_blank=True, max_length=2000, trim_whitespace=True)

    class Meta:
        model = CustomerProfile
        fields = ("id", "name", "email", "phone", "dietary_preferences", "dietary_restrictions", "allergies", "health_conditions", "health_goals")
        read_only_fields = ("id", "name", "email")

    def get_name(self, obj):
        user = obj.account.user
        return user.get_full_name().strip() or user.username

    def get_email(self, obj):
        return obj.account.user.email

class CustomerProfileView(APIView):
    permission_classes = [IsAuthenticated, IsCustomer]

    def _profile(self, user, *, lock=False):
        try:
            query = CustomerProfile.objects.select_related("account__user")
            if lock:
                query = query.select_for_update()
            return query.get(account=user.account_profile)
        except (ObjectDoesNotExist, CustomerProfile.DoesNotExist) as error:
            raise PermissionDenied("A Customer profile is required.") from error

    def get(self, request):
        profile = self._profile(request.user)
        return Response(CustomerProfileSerializer(profile).data)

    def patch(self, request):
        with transaction.atomic():
            profile = self._profile(request.user, lock=True)
            serializer = CustomerProfileSerializer(profile, data=request.data, partial=True)
            serializer.is_valid(raise_exception=True)
            serializer.save()
        profile = self._profile(request.user)
        return Response(CustomerProfileSerializer(profile).data)
