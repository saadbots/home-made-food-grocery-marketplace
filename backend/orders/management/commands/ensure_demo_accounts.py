import secrets

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from orders.auth_views import demo_enabled
from orders.models import AccountProfile, ChefProfile, CustomerProfile


class Command(BaseCommand):
    help = "Create or verify non-production demo Customer and approved Chef accounts."

    @transaction.atomic
    def handle(self, *args, **options):
        if not demo_enabled():
            raise CommandError("Demo accounts require DEBUG=True, DEMO_LOGIN_ENABLED=true, and a non-production environment.")

        User = get_user_model()
        for role in (AccountProfile.Role.CUSTOMER, AccountProfile.Role.CHEF):
            email = f"demo.{role}@example.test"
            user = User.objects.filter(username__iexact=email).first()
            if user is None:
                user = User.objects.create_user(
                    username=email,
                    email=email,
                    first_name=f"Demo {role.title()}",
                    password=secrets.token_urlsafe(48),
                )
            account, created = AccountProfile.objects.get_or_create(user=user, defaults={"role": role})
            if account.role != role:
                raise CommandError(f"The reserved demo identity for {role} is already assigned another role.")
            if role == AccountProfile.Role.CUSTOMER:
                CustomerProfile.objects.get_or_create(account=account)
            else:
                ChefProfile.objects.get_or_create(
                    account=account,
                    defaults={
                        "approval_status": ChefProfile.ApprovalStatus.APPROVED,
                        "approved_at": timezone.now(),
                    },
                )
            self.stdout.write(f"Verified demo {role} account (created={created}).")

        self.stdout.write(self.style.SUCCESS("Demo accounts are ready. Existing account fields and passwords were preserved."))
