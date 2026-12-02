from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("orders", "0001_initial"),
    ]

    operations = [
        migrations.CreateModel(
            name="MenuItem",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("name", models.CharField(max_length=150)),
                ("category", models.CharField(max_length=80)),
                ("price", models.DecimalField(decimal_places=2, max_digits=10)),
                ("status", models.CharField(choices=[("Published", "Published"), ("Draft", "Draft")], default="Published", max_length=20)),
                ("description", models.TextField(blank=True)),
                ("ingredients", models.TextField(blank=True)),
                ("allergens", models.TextField(blank=True)),
                ("image_url", models.URLField(blank=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
            options={"ordering": ["id"]},
        ),
        migrations.CreateModel(
            name="InventoryItem",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("name", models.CharField(max_length=150)),
                ("note", models.CharField(blank=True, max_length=160)),
                ("quantity", models.PositiveIntegerField(default=0)),
                ("unit", models.CharField(default="units on hand", max_length=50)),
                ("low_at", models.PositiveIntegerField(default=0)),
                ("item_type", models.CharField(choices=[("capacity", "Meal capacity"), ("ingredient", "Ingredient")], default="ingredient", max_length=20)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
            options={"ordering": ["id"]},
        ),
        migrations.CreateModel(
            name="CustomRequest",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("customer", models.CharField(max_length=120)),
                ("details", models.TextField()),
                ("date", models.DateField(blank=True, null=True)),
                ("status", models.CharField(choices=[("New", "New"), ("Quoted", "Quoted"), ("Accepted", "Accepted"), ("Declined", "Declined"), ("Completed", "Completed")], default="New", max_length=20)),
                ("quote", models.DecimalField(blank=True, decimal_places=2, max_digits=10, null=True)),
                ("message", models.TextField(blank=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
            options={"ordering": ["-created_at"]},
        ),
    ]
