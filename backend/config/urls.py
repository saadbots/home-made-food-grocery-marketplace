
from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/auth/", include("orders.auth_urls")),
    path("api/v1/", include("orders.v1_urls")),
    path("api/v1/", include("orders.grocery_urls")),
    path("api/", include("orders.urls")),
]
