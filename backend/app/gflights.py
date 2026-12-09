"""Décodage des liens Google Flights.

Le paramètre `tfs` d'une URL Google Flights est un message Protocol Buffers encodé en base64 (URL-safe).
Structure observée (non documentée par Google, donc décodage défensif) :

    1: version (varint)          2: type de voyage (1 = aller-retour, 2 = aller simple, 3 = multi-destinations)
    3: trajet (répété)
        2: date "AAAA-MM-JJ"
        4: segment choisi (répété) -> 1: origine, 2: date, 3: destination, 5: compagnie, 6: numéro de vol
        13: lieu de départ   -> 1: type (1 = aéroport), 2: code
        14: lieu d'arrivée   -> idem
    8: nombre d'adultes          9: classe de cabine

Un lien de *réservation* (après avoir choisi les vols) contient les segments ;
un lien de *recherche* ne contient que les villes et les dates.
"""

from __future__ import annotations

import base64
import re
from urllib.parse import parse_qs, urlparse

import httpx

from .models import Itinerary, Journey, Segment

ALLOWED_SHORT_HOSTS = {"g.co", "goo.gl", "www.google.com", "google.com"}


class GoogleFlightsError(ValueError):
    pass


def _varint(buf: bytes, pos: int) -> tuple[int, int]:
    result = shift = 0
    while True:
        if pos >= len(buf):
            raise GoogleFlightsError("Message tronqué")
        b = buf[pos]
        pos += 1
        result |= (b & 0x7F) << shift
        if not b & 0x80:
            return result, pos
        shift += 7
        if shift > 70:
            raise GoogleFlightsError("Varint invalide")


def parse_message(buf: bytes) -> dict[int, list]:
    """Parse générique : {numéro de champ: [valeurs]} (int pour varint, bytes sinon)."""
    fields: dict[int, list] = {}
    pos = 0
    while pos < len(buf):
        key, pos = _varint(buf, pos)
        num, wire = key >> 3, key & 7
        if wire == 0:
            val, pos = _varint(buf, pos)
        elif wire == 2:
            length, pos = _varint(buf, pos)
            val = buf[pos : pos + length]
            if len(val) != length:
                raise GoogleFlightsError("Champ tronqué")
            pos += length
        elif wire == 1:
            val, pos = buf[pos : pos + 8], pos + 8
        elif wire == 5:
            val, pos = buf[pos : pos + 4], pos + 4
        else:
            raise GoogleFlightsError(f"Type de champ non géré : {wire}")
        fields.setdefault(num, []).append(val)
    return fields


def _text(fields: dict, num: int) -> str | None:
    vals = fields.get(num)
    if not vals or not isinstance(vals[0], bytes):
        return None
    try:
        return vals[0].decode("utf-8")
    except UnicodeDecodeError:
        return None


def _place(raw: bytes | None) -> str | None:
    if raw is None:
        return None
    code = _text(parse_message(raw), 2)
    return code.upper() if code and re.fullmatch(r"[A-Za-z]{3}", code) else None


def decode_tfs(tfs: str) -> Itinerary:
    padded = tfs + "=" * (-len(tfs) % 4)
    try:
        raw = base64.urlsafe_b64decode(padded)
    except (ValueError, base64.binascii.Error) as exc:
        raise GoogleFlightsError("Paramètre tfs illisible") from exc

    top = parse_message(raw)
    journeys: list[Journey] = []
    search_only = False
    for jraw in top.get(3, []):
        j = parse_message(jraw)
        segments = []
        for sraw in j.get(4, []):
            s = parse_message(sraw)
            origin, dest = _text(s, 1), _text(s, 3)
            if not origin or not dest:
                continue
            segments.append(
                Segment(
                    origin=origin,
                    destination=dest,
                    date=_text(s, 2),
                    carrier=_text(s, 5),
                    flight_number=_text(s, 6),
                )
            )
        if not segments:
            origin = _place(j.get(13, [None])[0])
            dest = _place(j.get(14, [None])[0])
            if origin and dest:
                search_only = True
                segments.append(Segment(origin=origin, destination=dest, date=_text(j, 2)))
        if segments:
            journeys.append(Journey(segments=segments))

    if not journeys:
        raise GoogleFlightsError("Aucun trajet trouvé dans ce lien")
    note = (
        "Lien de recherche : les escales ne sont pas encore choisies. Sur Google Flights, sélectionne l'aller et le retour, puis copie le lien de la page de réservation pour analyser les escales."
        if search_only
        else "Horaires non inclus dans le lien Google Flights : la durée des escales n'est pas vérifiée."
    )
    return Itinerary(journeys=journeys, source="google_flights", note=note)


def extract_tfs(url: str) -> str:
    parsed = urlparse(url.strip())
    if not parsed.netloc.endswith("google.com"):
        raise GoogleFlightsError("Ce n'est pas un lien Google Flights")
    tfs = parse_qs(parsed.query).get("tfs")
    if not tfs:
        raise GoogleFlightsError("Le lien ne contient pas de paramètre tfs : copie le lien depuis la barre d'adresse")
    return tfs[0]


async def resolve_short_link(url: str) -> str:
    """Suit les redirections des liens de partage courts (g.co, goo.gl) vers google.com."""
    host = urlparse(url).netloc.lower()
    if host not in ALLOWED_SHORT_HOSTS:
        raise GoogleFlightsError("Hôte non autorisé")
    async with httpx.AsyncClient(follow_redirects=True, timeout=10, max_redirects=5) as client:
        resp = await client.get(url)
        final = str(resp.url)
    if not urlparse(final).netloc.endswith("google.com"):
        raise GoogleFlightsError("Le lien court ne mène pas à Google Flights")
    return final


async def itinerary_from_url(url: str) -> Itinerary:
    host = urlparse(url.strip()).netloc.lower()
    if host in ("g.co", "goo.gl"):
        url = await resolve_short_link(url)
    return decode_tfs(extract_tfs(url))
