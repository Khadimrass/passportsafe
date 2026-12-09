"""Télécharge et compacte les jeux de données ouverts utilisés par PassportSafe.

Sources (toutes open data) :
- Passport Index (ilyankou/passport-index-dataset, licence MIT) : exigences d'entrée par passeport.
- mwgg/Airports (licence MIT) : aéroports avec code IATA, pays et fuseau horaire.
- OpenFlights airlines.dat (ODbL) : noms des compagnies par code IATA.
- stefangabos/world_countries (LGPL/MIT) : noms des pays en français.

Usage :
    python scripts/build_data.py                 # télécharge depuis GitHub
    python scripts/build_data.py --from-dir dl/  # utilise des fichiers déjà téléchargés
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import urllib.request
from datetime import date
from pathlib import Path

SOURCES = {
    "passport.csv": "https://raw.githubusercontent.com/ilyankou/passport-index-dataset/master/passport-index-tidy-iso2.csv",
    "airports.json": "https://raw.githubusercontent.com/mwgg/Airports/master/airports.json",
    "airlines.dat": "https://raw.githubusercontent.com/jpatokal/openflights/master/data/airlines.dat",
    "countries_fr.json": "https://raw.githubusercontent.com/stefangabos/world_countries/master/data/countries/fr/countries.json",
}

OUT_DIR = Path(__file__).resolve().parents[1] / "app" / "data"


def read_source(name: str, from_dir: Path | None) -> bytes:
    if from_dir is not None:
        return (from_dir / name).read_bytes()
    with urllib.request.urlopen(SOURCES[name], timeout=60) as resp:  # noqa: S310 (URLs fixes)
        return resp.read()


def build_passports(raw: bytes) -> dict:
    """{passeport: {destination: exigence}} — exigence brute du jeu de données."""
    out: dict[str, dict[str, str]] = {}
    for row in csv.DictReader(io.StringIO(raw.decode("utf-8"))):
        out.setdefault(row["Passport"], {})[row["Destination"]] = row["Requirement"].strip()
    return out


def build_airports(raw: bytes) -> dict:
    """{IATA: {name, city, country, tz, lat, lon}} — uniquement les aéroports ayant un code IATA."""
    out = {}
    for ap in json.loads(raw).values():
        iata = (ap.get("iata") or "").strip().upper()
        if len(iata) != 3:
            continue
        out[iata] = {
            "name": ap.get("name", ""),
            "city": ap.get("city", ""),
            "country": (ap.get("country") or "").upper(),
            "tz": ap.get("tz", ""),
            "lat": round(float(ap.get("lat") or 0), 3),
            "lon": round(float(ap.get("lon") or 0), 3),
        }
    return out


def build_airlines(raw: bytes) -> dict:
    """{code IATA: nom} — préfère les compagnies actives quand un code est réutilisé."""
    out: dict[str, str] = {}
    active: set[str] = set()
    for row in csv.reader(io.StringIO(raw.decode("utf-8", errors="replace"))):
        if len(row) < 8:
            continue
        name, iata, is_active = row[1], row[3], row[7]
        if not iata or iata in ("\\N", "-", "") or len(iata) != 2:
            continue
        if iata in active and is_active != "Y":
            continue
        out[iata] = name
        if is_active == "Y":
            active.add(iata)
    return out


def build_countries(raw: bytes) -> dict:
    return {c["alpha2"].upper(): c["name"] for c in json.loads(raw)}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--from-dir", type=Path, default=None)
    args = parser.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    builders = {
        "passports.json": ("passport.csv", build_passports),
        "airports.json": ("airports.json", build_airports),
        "airlines.json": ("airlines.dat", build_airlines),
        "countries_fr.json": ("countries_fr.json", build_countries),
    }
    for out_name, (src, fn) in builders.items():
        data = fn(read_source(src, args.from_dir))
        (OUT_DIR / out_name).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"{out_name}: {len(data)} entrées")

    meta = {"built_on": date.today().isoformat(), "sources": SOURCES}
    (OUT_DIR / "datasets_meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
