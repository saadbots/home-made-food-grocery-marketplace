from django.urls import path

from .auth_views import (
    ChefRegistrationView, CurrentUserView, CustomerRegistrationView,
    DemoAvailabilityView, DemoLoginView, LoginView, LogoutView, RefreshView,
)

urlpatterns = [
    path("register/customer/", CustomerRegistrationView.as_view(), name="register-customer"),
    path("register/chef/", ChefRegistrationView.as_view(), name="register-chef"),
    path("login/", LoginView.as_view(), name="login"),
    path("refresh/", RefreshView.as_view(), name="token-refresh"),
    path("logout/", LogoutView.as_view(), name="logout"),
    path("me/", CurrentUserView.as_view(), name="current-user"),
    path("demo/availability/", DemoAvailabilityView.as_view(), name="demo-availability"),
    path("demo/login/", DemoLoginView.as_view(), name="demo-login"),
]
