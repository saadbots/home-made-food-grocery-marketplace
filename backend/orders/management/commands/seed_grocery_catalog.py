from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from orders.models import GroceryProduct


DEMO_PRODUCTS = (
    ("rice-coarse", "Coarse rice", "Staple grains", "Locally sourced coarse rice for everyday meals.", "53.00", "kg", 40),
    ("masoor-dal", "Masoor dal", "Pulses", "Large-grain red lentils, sold by weight.", "95.00", "kg", 30),
    ("eggs-dozen", "Farm eggs", "Dairy & eggs", "A dozen eggs for home cooking.", "132.00", "dozen", 24),
    ("potato-local", "Local potatoes", "Vegetables", "Fresh local potatoes, sold by weight.", "28.00", "kg", 35),
    ("onion-local", "Local onions", "Vegetables", "Everyday cooking onions, sold by weight.", "53.00", "kg", 28),
    ("tomato-local", "Local tomatoes", "Vegetables", "Seasonal tomatoes, sold by weight.", "130.00", "kg", 18),
    ("milk-pasteurized", "Pasteurized milk", "Dairy & eggs", "Pasteurized milk for daily use.", "146.00", "litre", 20),
    ("soybean-oil", "Soybean oil", "Cooking essentials", "Soybean cooking oil, sold by litre.", "204.00", "litre", 16),
    ("seasonal-greens", "Seasonal leafy greens", "Vegetables", "Seasonal leafy greens for home cooking.", "90.00", "kg", 12),
)


class Command(BaseCommand):
    help = "Safely add missing central grocery demo products in a non-production environment."

    @transaction.atomic
    def handle(self, *args, **options):
        environment = str(getattr(settings, "ENVIRONMENT", "development")).lower()
        if not settings.DEBUG or environment in {"production", "prod", "staging"}:
            raise CommandError("Demo catalog seeding is allowed only with DEBUG=True in a local/development environment.")

        created = 0
        existing = 0
        for key, name, category, description, price, unit, stock in DEMO_PRODUCTS:
            _, was_created = GroceryProduct.objects.get_or_create(
                seed_key=key,
                defaults={
                    "name": name,
                    "description": description,
                    "category": category,
                    "price": price,
                    "unit": unit,
                    "stock_quantity": stock,
                    "is_available": True,
                    "status": GroceryProduct.Status.PUBLISHED,
                    "is_featured": key in {"rice-coarse", "eggs-dozen", "tomato-local"},
                    "source_type": GroceryProduct.SourceType.CENTRAL,
                    "chef": None,
                    "image_url": "",
                },
            )
            created += int(was_created)
            existing += int(not was_created)
        self.stdout.write(self.style.SUCCESS(f"Grocery demo catalog checked: {created} added, {existing} already present; existing values were preserved."))
