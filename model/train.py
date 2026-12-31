"""Trains the pair model on model/data/pairs.csv and writes src/core/model.json.

Logistic regression is enough here: the signals already say what matters, the result is 15 numbers that anyone can
read, and it runs in a browser without a library.
"""

import json
from pathlib import Path

import numpy as np
from sklearn.linear_model import LogisticRegressionCV
from sklearn.metrics import average_precision_score, brier_score_loss
from sklearn.model_selection import GroupKFold

ROOT = Path(__file__).parent.parent
pairs = ROOT / "model/data/pairs.csv"
names = pairs.open().readline().strip().split(",")[:-2]
table = np.genfromtxt(pairs, delimiter=",", skip_header=1)
signals, months, same = table[:, :-2], table[:, -2].astype(int), table[:, -1].astype(int)

# A month is either learned from or tested on, never split between the two.
held = months % 5 == 0
folds = list(GroupKFold(5).split(signals[~held], same[~held], months[~held]))
model = LogisticRegressionCV(alphas=np.logspace(-3, 2, 11), cv=folds, scoring="neg_log_loss", l1_ratios=(0,), max_iter=5000)
model.fit(signals[~held], same[~held])

chance = model.predict_proba(signals[held])[:, 1]
print(f"pairs: {(~held).sum():,} to learn from, {held.sum():,} to test")
print(f"average precision {average_precision_score(same[held], chance):.4f}, Brier score {brier_score_loss(same[held], chance):.4f}")
for low, high in ((0, 0.35), (0.35, 0.9), (0.9, 1.01)):
    part = (chance >= low) & (chance < high)
    print(f"chance {low:.2f} to {min(high, 1):.2f}: {part.sum():6,} pairs, {same[held][part].mean():7.2%} are the same bill")

weights = {name: round(float(w), 3) for name, w in zip(names, model.coef_[0], strict=True)}
print(json.dumps(weights, indent=2))
out = {"bias": round(float(model.intercept_[0]), 3), "weights": weights}
(ROOT / "src/core/model.json").write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
