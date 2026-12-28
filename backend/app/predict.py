"""« Acheter maintenant ou attendre ? »

Question modélisée : le prix va-t-il baisser d'au moins 5 % dans les 7 prochains jours ?
- Les exemples d'entraînement viennent des séries de prix réelles collectées (historique Google Flights
  + nos relevés quotidiens), une série par route et date de départ.
- Pour chaque jour t d'une série, on calcule des variables à partir du passé uniquement (pas de fuite
  d'information) et la cible à partir des 7 jours suivants.
- Modèle : HistGradientBoostingClassifier (scikit-learn), évalué sur une coupure temporelle
  (on entraîne sur le passé, on teste sur la période la plus récente) contre une référence naïve.
- Tant qu'il n'y a pas assez de données, un jeu de règles transparentes prend le relais.
"""

from __future__ import annotations

import io
import pickle
import statistics
from dataclasses import dataclass, field
from datetime import date, timedelta

import numpy as np
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import db as dbm
from .langue import t

MODEL_NAME = "buy_or_wait"
HORIZON_DAYS = 7
DROP_THRESHOLD = 0.05
MIN_SAMPLES = 150
FEATURES = [
    "days_to_departure",
    "price_vs_min",
    "price_vs_median",
    "slope_7",
    "slope_14",
    "volatility_14",
    "n_days_observed",
    "departure_month",
    "departure_weekday",
]


@dataclass
class Recommendation:
    decision: str  # buy | wait | watch
    label: str
    confidence: float | None
    method: str  # model | rules
    reasons: list[str] = field(default_factory=list)
    probability_drop: float | None = None

    def as_dict(self) -> dict:
        return self.__dict__.copy()


LABELS = {"buy": "Acheter maintenant", "wait": "Attendre", "watch": "Surveiller"}
LABELS_EN = {"buy": "Buy now", "wait": "Wait", "watch": "Keep watching"}


def label(decision: str) -> str:
    return t(LABELS, LABELS_EN)[decision]


# --------------------------------------------------------------------------- séries et variables


def daily_series(points: list[tuple[str, float]]) -> list[tuple[date, float]]:
    """Agrège en un prix par jour (le minimum observé ce jour-là), trié par date."""
    by_day: dict[date, float] = {}
    for day_str, price in points:
        d = date.fromisoformat(day_str)
        by_day[d] = min(price, by_day.get(d, price))
    return sorted(by_day.items())


def _price_at_or_before(series: list[tuple[date, float]], idx: int, days_back: int) -> float | None:
    target = series[idx][0] - timedelta(days=days_back)
    best = None
    for d, p in series[: idx + 1]:
        if d <= target:
            best = p
    return best


def features_at(series: list[tuple[date, float]], idx: int, departure: date) -> dict[str, float]:
    today, price = series[idx]
    past = [p for _, p in series[: idx + 1]]
    window14 = [p for d, p in series[: idx + 1] if d > today - timedelta(days=14)]
    p7 = _price_at_or_before(series, idx, 7)
    p14 = _price_at_or_before(series, idx, 14)
    mean14 = statistics.fmean(window14)
    return {
        "days_to_departure": (departure - today).days,
        "price_vs_min": price / min(past),
        "price_vs_median": price / statistics.median(past),
        "slope_7": (price - p7) / p7 if p7 else 0.0,
        "slope_14": (price - p14) / p14 if p14 else 0.0,
        "volatility_14": (statistics.pstdev(window14) / mean14) if len(window14) > 1 else 0.0,
        "n_days_observed": (today - series[0][0]).days,
        "departure_month": departure.month,
        "departure_weekday": departure.weekday(),
    }


def label_at(series: list[tuple[date, float]], idx: int, departure: date) -> int | None:
    """1 = le prix baisse d'au moins 5 % dans les 7 jours (il valait mieux attendre), 0 = non. None si inconnu."""
    today, price = series[idx]
    horizon_end = min(today + timedelta(days=HORIZON_DAYS), departure)
    if series[-1][0] < horizon_end or horizon_end <= today:
        return None
    future = [p for d, p in series[idx + 1 :] if d <= horizon_end]
    if not future:
        return None
    return int(min(future) <= price * (1 - DROP_THRESHOLD))


def build_dataset(series_by_route: dict[str, tuple[date, list[tuple[date, float]]]]):
    """Retourne (X, y, dates d'observation) à partir de toutes les séries."""
    rows, labels, days = [], [], []
    for _, (departure, series) in series_by_route.items():
        for idx in range(len(series)):
            if series[idx][0] >= departure:
                break
            y = label_at(series, idx, departure)
            if y is None:
                continue
            f = features_at(series, idx, departure)
            rows.append([f[k] for k in FEATURES])
            labels.append(y)
            days.append(series[idx][0])
    return np.array(rows, dtype=float), np.array(labels, dtype=int), days


def load_series(db: Session) -> dict[str, tuple[date, list[tuple[date, float]]]]:
    grouped: dict[str, tuple[str, list[tuple[str, float]]]] = {}
    for p in db.scalars(select(dbm.PricePoint)):
        grouped.setdefault(p.route_key, (p.departure_date, []))[1].append((p.observed_on, p.price))
    return {k: (date.fromisoformat(dep), daily_series(pts)) for k, (dep, pts) in grouped.items()}


# --------------------------------------------------------------------------- entraînement


def train(db: Session, min_samples: int = MIN_SAMPLES) -> dict:
    from sklearn.ensemble import HistGradientBoostingClassifier
    from sklearn.metrics import accuracy_score, precision_score, recall_score, roc_auc_score

    X, y, days = build_dataset(load_series(db))
    if len(y) < min_samples or len(set(y.tolist())) < 2:
        return {"trained": False, "reason": f"Pas assez de données : {len(y)} exemples (minimum {min_samples}, avec des baisses et des hausses)."}

    order = np.argsort(np.array(days, dtype="datetime64[D]"))
    X, y = X[order], y[order]
    cut = int(len(y) * 0.8)
    X_train, y_train, X_test, y_test = X[:cut], y[:cut], X[cut:], y[cut:]

    model = HistGradientBoostingClassifier(max_depth=3, learning_rate=0.08, max_iter=200, random_state=0)
    model.fit(X_train, y_train)
    proba = model.predict_proba(X_test)[:, 1]
    pred = (proba >= 0.5).astype(int)
    majority = int(round(y_train.mean()))
    metrics = {
        "n_train": int(len(y_train)),
        "n_test": int(len(y_test)),
        "share_drops": round(float(y.mean()), 3),
        "accuracy": round(float(accuracy_score(y_test, pred)), 3),
        "baseline_accuracy": round(float(accuracy_score(y_test, np.full_like(y_test, majority))), 3),
        "precision_wait": round(float(precision_score(y_test, pred, zero_division=0)), 3),
        "recall_wait": round(float(recall_score(y_test, pred, zero_division=0)), 3),
        "roc_auc": round(float(roc_auc_score(y_test, proba)), 3) if len(set(y_test.tolist())) > 1 else None,
    }
    # Le modèle final est réentraîné sur toutes les données.
    model.fit(X, y)
    buf = io.BytesIO()
    pickle.dump({"model": model, "features": FEATURES}, buf)
    db.add(dbm.TrainedModel(name=MODEL_NAME, n_samples=int(len(y)), metrics=metrics, blob=buf.getvalue()))
    db.commit()
    return {"trained": True, "metrics": metrics, "n_samples": int(len(y))}


def latest_model(db: Session) -> dbm.TrainedModel | None:
    return db.scalar(select(dbm.TrainedModel).where(dbm.TrainedModel.name == MODEL_NAME).order_by(dbm.TrainedModel.trained_at.desc()).limit(1))


# --------------------------------------------------------------------------- recommandation


def rules_recommendation(price: float, days_to_departure: int, price_level: str | None, typical_low: float | None, slope_7: float | None) -> Recommendation:
    reasons = []
    if days_to_departure <= 21:
        reasons.append(
            t(
                f"Départ dans {days_to_departure} jours : les prix baissent rarement aussi près du départ.",
                f"Departure in {days_to_departure} days: prices rarely drop this close to departure.",
            )
        )
        return Recommendation("buy", label("buy"), None, "rules", reasons)
    if price_level == "low" or (typical_low is not None and price <= typical_low):
        reasons.append(t("Google Flights juge ce prix bas par rapport à l'habitude sur cette route.", "Google Flights rates this price as low for this route."))
        return Recommendation("buy", label("buy"), None, "rules", reasons)
    if price_level == "high" and days_to_departure > 45:
        reasons.append(
            t("Prix élevé pour cette route et départ encore lointain : il reste du temps pour une baisse.", "High price for this route and departure still far off: there is time for a drop.")
        )
        return Recommendation("wait", label("wait"), None, "rules", reasons)
    if slope_7 is not None and slope_7 <= -0.03 and days_to_departure > 30:
        reasons.append(t("Le prix baisse depuis une semaine.", "The price has been falling for a week."))
        return Recommendation("wait", label("wait"), None, "rules", reasons)
    reasons.append(t("Prix dans la moyenne : continue de surveiller, tu seras alerté en cas de baisse.", "Average price: keep watching, you will be alerted if it drops."))
    return Recommendation("watch", label("watch"), None, "rules", reasons)


def recommend(
    db: Session,
    series: list[tuple[date, float]],
    departure: date,
    price_level: str | None = None,
    typical_low: float | None = None,
) -> Recommendation | None:
    if not series:
        return None
    idx = len(series) - 1
    feats = features_at(series, idx, departure)
    price = series[idx][1]
    days_left = int(feats["days_to_departure"])

    stored = latest_model(db)
    if stored is None or days_left <= 14:
        rec = rules_recommendation(price, days_left, price_level, typical_low, feats["slope_7"] if idx > 0 else None)
        if stored is None:
            rec.reasons.append(
                t("Méthode : règles simples (le modèle n'a pas encore assez de données pour être entraîné).", "Method: simple rules (the model does not have enough data to be trained yet).")
            )
        return rec

    bundle = pickle.loads(stored.blob)  # noqa: S301 — blob produit par notre propre entraînement
    x = np.array([[feats[k] for k in bundle["features"]]], dtype=float)
    p_drop = float(bundle["model"].predict_proba(x)[0, 1])
    if p_drop >= 0.6:
        decision = "wait"
    elif p_drop <= 0.4:
        decision = "buy"
    else:
        decision = "watch"
    reasons = [
        t(
            f"Probabilité d'une baisse d'au moins {int(DROP_THRESHOLD * 100)} % dans les {HORIZON_DAYS} jours : {round(p_drop * 100)} %.",
            f"Probability of a drop of at least {int(DROP_THRESHOLD * 100)}% within {HORIZON_DAYS} days: {round(p_drop * 100)}%.",
        ),
        t(
            f"Modèle entraîné sur {stored.n_samples} observations réelles (précision sur la période test : {round(stored.metrics.get('accuracy', 0) * 100)} %).",
            f"Model trained on {stored.n_samples} real observations (accuracy on the test period: {round(stored.metrics.get('accuracy', 0) * 100)}%).",
        ),
    ]
    if price_level:
        reasons.append(
            {
                "low": t("Google Flights juge ce prix bas.", "Google Flights rates this price as low."),
                "typical": t("Google Flights juge ce prix habituel.", "Google Flights rates this price as typical."),
                "high": t("Google Flights juge ce prix élevé.", "Google Flights rates this price as high."),
            }.get(price_level, "")
        )
    return Recommendation(decision, label(decision), round(max(p_drop, 1 - p_drop), 2), "model", [r for r in reasons if r], round(p_drop, 3))
