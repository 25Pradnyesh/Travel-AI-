import os

# Tests never call Google Places (paid once billing is on) unless a test opts in itself: the local
# engine/.env can hold a real key, and the default provider uses Google whenever a key is set.
os.environ.setdefault("GOOGLE_PLACES_ENABLED", "false")
