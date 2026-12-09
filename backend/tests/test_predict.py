"""Tests du pipeline de prédiction.

Les séries ci-dessous sont SYNTHÉTIQUES : elles servent uniquement à vérifier la mécanique
(variables, cible sans fuite d'information, entraînement, évaluation). Le modèle réel est entraîné
sur les prix collectés en production.
"""

import math
import random
from datetime import date, timedelta

from app import db as dbm
from app import predict


def test_label_looks_only_at_next_seven_days():
    start = date(2027, 1, 1)
    series = [(start + timedelta(days=i), p) for i, p in enumerate([100, 100, 100, 100, 100, 100, 100, 94, 120])]
    dep = date(2027, 3, 1)
    assert predict.label_at(series, 0, dep) == 1  # 94 <= 95 au jour 7
    assert predict.label_at(series, 1, dep) == 1
    assert predict.label_at(series, 7, dep) is None  # pas 7 jours de recul après


def test_features_use_past_only():
    start = date(2027, 1, 1)
    series = [(start + timedelta(days=i), 100 + i) for i in range(20)]
    f = predict.features_at(series, 10, date(2027, 2, 1))
    assert f["days_to_departure"] == 21
    assert f["price_vs_min"] == 110 / 100
    assert round(f["slope_7"], 4) == round((110 - 103) / 103, 4)


def _synthetic(db, n_routes=12, days=90):
    rng = random.Random(1)
    for r in range(n_routes):
        dep = date(2027, 1, 1) + timedelta(days=days + r)
        key = f"AAA-BB{r}-{dep}-ONEWAY-EUR"
        for d in range(days):
            day = date(2027, 1, 1) + timedelta(days=d)
            price = 300 + 40 * math.sin((d + r * 3) / 6) + rng.uniform(-8, 8) + d * 0.5
            db.add(dbm.PricePoint(route_key=key, departure_date=dep.isoformat(), observed_on=day.isoformat(), price=price, source="google"))
    db.commit()


def test_train_and_recommend_with_model(db):
    assert predict.train(db)["trained"] is False
    _synthetic(db)
    out = predict.train(db)
    assert out["trained"] is True
    m = out["metrics"]
    assert m["n_train"] > m["n_test"] > 0
    assert 0 <= m["accuracy"] <= 1 and "baseline_accuracy" in m
    series = predict.daily_series([(p.observed_on, p.price) for p in db.query(dbm.PricePoint).filter(dbm.PricePoint.route_key.like("AAA-BB0-%"))])
    rec = predict.recommend(db, series[:40], date(2027, 4, 1))
    assert rec.method == "model" and rec.decision in ("buy", "wait", "watch")
    assert rec.probability_drop is not None
