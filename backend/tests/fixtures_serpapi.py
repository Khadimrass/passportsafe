"""Réponse SerpApi réduite, au format documenté (https://serpapi.com/google-flights-api)."""

RESPONSE = {
    "best_flights": [
        {
            "flights": [
                {
                    "departure_airport": {"name": "Istanbul Airport", "id": "IST", "time": "2027-05-24 23:55"},
                    "arrival_airport": {"name": "Addis Ababa Bole International Airport", "id": "ADD", "time": "2027-05-25 04:10"},
                    "duration": 315,
                    "airline": "Ethiopian",
                    "flight_number": "ET 721",
                },
                {
                    "departure_airport": {"name": "Addis Ababa Bole International Airport", "id": "ADD", "time": "2027-05-25 07:55"},
                    "arrival_airport": {"name": "Ivato International Airport", "id": "TNR", "time": "2027-05-25 13:50"},
                    "duration": 295,
                    "airline": "Ethiopian",
                    "flight_number": "ET 853",
                },
            ],
            "layovers": [{"duration": 225, "name": "Addis Ababa Bole International Airport", "id": "ADD"}],
            "total_duration": 835,
            "price": 48879,
            "type": "Round trip",
            "departure_token": "x",
        }
    ],
    "other_flights": [
        {
            "flights": [
                {
                    "departure_airport": {"name": "Istanbul Airport", "id": "IST", "time": "2027-05-24 06:30"},
                    "arrival_airport": {"name": "Paris Charles de Gaulle", "id": "CDG", "time": "2027-05-24 09:10"},
                    "duration": 220,
                    "airline": "Air France",
                    "flight_number": "AF 1391",
                },
                {
                    "departure_airport": {"name": "Paris Charles de Gaulle", "id": "CDG", "time": "2027-05-24 10:20"},
                    "arrival_airport": {"name": "Ivato International Airport", "id": "TNR", "time": "2027-05-24 22:15"},
                    "duration": 655,
                    "airline": "Air France",
                    "flight_number": "AF 934",
                },
            ],
            "layovers": [{"duration": 70, "name": "Paris Charles de Gaulle", "id": "CDG"}],
            "total_duration": 945,
            "price": 41000,
            "type": "Round trip",
        },
        {"flights": [], "price": 1},
    ],
    "price_insights": {
        "lowest_price": 41000,
        "price_level": "typical",
        "typical_price_range": [42000, 56000],
        "price_history": [[1796000000, 52000], [1796086400, 51000], [1796172800, 50500]],
    },
}
