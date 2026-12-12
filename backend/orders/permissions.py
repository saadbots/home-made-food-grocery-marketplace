from rest_framework.permissions import BasePermission


class IsAccountRole(BasePermission):
    role = None

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        profile = getattr(user, "account_profile", None)
        if profile is None or profile.role != self.role:
            return False
        if self.role == "chef":
            chef = getattr(profile, "chef", None)
            return chef is not None and chef.approval_status == "approved"
        return True


class IsCustomer(IsAccountRole):
    role = "customer"


class IsApprovedChef(IsAccountRole):
    role = "chef"
