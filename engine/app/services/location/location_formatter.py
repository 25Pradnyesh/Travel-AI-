import re
class LocationFormatter:

    # ==================================================
    # Main Formatter
    # ==================================================

    def format(
        self,
        query: str,
        place: dict,
    ):

        display_name = (
            place.get(
                "display_name",
                "",
            )
            .strip()
        )

        address = (
            place.get(
                "formatted_address",
                "",
            )
            .strip()
        )

        parts = [

            part.strip()

            for part in address.split(",")

            # A bare postcode ("48130") is neither a state nor a town.
            if part.strip() and not re.fullmatch(r"[\d\s-]+", part.strip())

        ]

        country = ""
        state = ""
        locality = ""

        # If the last address segment is numeric or a postal code, the country is the preceding segment
        clean_last = parts[-1].strip() if parts else ""
        if len(parts) >= 2 and (
            clean_last.isdigit()
            or (len(clean_last) <= 8 and any(c.isdigit() for c in clean_last) and not any(w in clean_last.lower() for w in ["island", "republic", "states", "kingdom"]))
        ):
            country = parts[-2]
            state = parts[-3] if len(parts) >= 3 else ""
            locality = parts[-4] if len(parts) >= 4 else ""
        else:
            if len(parts) >= 1:
                country = parts[-1]
            if len(parts) >= 2:
                state = parts[-2]
            if len(parts) >= 3:
                locality = parts[-3]

        query_parts = self.extract_query_components(
            query,
        )
        # The searched text may end with the country ("Varenna, Lake Como, Italy"): keep it out of the region.
        region_parts = [p.strip() for p in query_parts["region"].split(",") if p.strip()]
        if region_parts and country and region_parts[-1].lower() == country.lower():
            query_parts["region"] = ", ".join(region_parts[:-1])
        # A lowercase hashtag clue ("banff") is not how the place is spelled: show the map's own name.
        if query_parts["city"] and query_parts["city"] == query_parts["city"].lower():
            query_parts["city"] = display_name.split(",")[0].strip() or query_parts["city"]

        travel_name = self.build_travel_name(

            city=query_parts["city"],

            region=query_parts["region"],

            display_name=display_name,

            country=country,

        )

        return {

            # ==================================================
            # Identity
            # ==================================================

            "id": place.get("id"),

            "verified_query": query,

            "name": display_name,

            "travel_name": travel_name,

            # ==================================================
            # Structured Location
            # ==================================================

            "city": query_parts["city"],

            "region": query_parts["region"],

            "locality": locality,

            "state": state,

            "country": country,

            # ==================================================
            # Coordinates
            # ==================================================

            "latitude": place.get(
                "latitude",
            ),

            "longitude": place.get(
                "longitude",
            ),

            # ==================================================
            # Address
            # ==================================================

            "address": address,

            "plus_code": place.get(
                "plus_code",
                {},
            ),

            "viewport": place.get(
                "viewport",
                {},
            ),

            # ==================================================
            # Google
            # ==================================================

            "google_maps_url": place.get(
                "google_maps_url",
                "",
            ),

            "website": place.get(
                "website",
                "",
            ),

            "phone": place.get(
                "phone",
                "",
            ),

            # ==================================================
            # Classification
            # ==================================================

            "primary_type": place.get(
                "primary_type",
                "",
            ),

            "types": place.get(
                "types",
                [],
            ),

            "business_status": place.get(
                "business_status",
                "",
            ),

            # ==================================================
            # Popularity
            # ==================================================

            "rating": float(place["rating"]) if place.get("rating") is not None else None,

            "user_rating_count": int(place["user_rating_count"]) if place.get("user_rating_count") is not None else None,

            "price_level": place.get(
                "price_level",
                "",
            ),

            "wikidata": place.get("wikidata"),
            "wikipedia": place.get("wikipedia"),
            "importance": place.get("importance"),
            "extratags": place.get("extratags", {}),

            # ==================================================
            # Travel Metadata
            # ==================================================

            "editorial_summary": place.get(
                "editorial_summary",
                "",
            ),

            "opening_hours": place.get(
                "opening_hours",
                [],
            ),

            "current_opening_hours": place.get(
                "current_opening_hours",
                [],
            ),

            "photos": place.get(
                "photos",
                [],
            ),

            "accessibility": place.get(
                "accessibility",
                {},
            ),

            "utc_offset_minutes": place.get(
                "utc_offset_minutes",
                0,
            ),

            # ==================================================
            # Nearby Intelligence
            # ==================================================

            "nearby_city": None,

            "nearby_airport": None,

            "nearby_railway": None,

            "nearby_landmarks": [],

            "nearby_attractions": [],

            "nearby_hotels": [],

            "nearby_restaurants": [],

            # ==================================================
            # Travel Intelligence
            # ==================================================

            "weather": None,

            "forecast": None,

            "best_season": None,

            "currency": place.get(
                "currency",
            ),

            "languages": place.get(
                "languages",
                [],
            ),

            "timezone": place.get(
                "timezone",
            ),

            "country_code": place.get(
                "country_code",
            ),

            "continent": place.get(
                "continent",
            ),

            "visa_required": None,

            # ==================================================
            # AI Layer
            # ==================================================

            "tourism_score": None,

            "hidden_gem_score": None,

            "gemini_verified": False,

            "gemini_reason": None,

            "confidence_reason": None,

        }

    # ==================================================
    # Query Parser
    # ==================================================

    def extract_query_components(
        self,
        query: str,
    ):

        query = query.strip()

        if not query:

            return {

                "city": "",

                "region": "",

            }

        if "," in query:

            parts = [

                part.strip()

                for part in query.split(",")

                if part.strip()

            ]

            return {

                "city": parts[0],

                "region": ", ".join(
                    parts[1:]
                ),

            }

        return {

            "city": query,

            "region": "",

        }

    # ==================================================
    # Frontend Display Name
    # ==================================================

    def build_travel_name(
        self,
        city: str,
        region: str,
        display_name: str,
        country: str,
    ):
        from engine.app.services.location.canonical_display_name import build_canonical_display_name
        return build_canonical_display_name(
            name=city or display_name,
            city=city,
            region=region,
            country=country,
        )