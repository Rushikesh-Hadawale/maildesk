"""Train from a CSV with text,label columns. Enron exports need human-assigned labels."""
import json
import sys
from pathlib import Path
import pandas as pd
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.naive_bayes import MultinomialNB

root = Path(__file__).resolve().parent
rows = pd.read_csv(sys.argv[1] if len(sys.argv)>1 else root/'examples.csv').dropna(subset=['text','label'])
labels = {'Complaint','Support','Inquiry','Spam','General'}
if set(rows.label) != labels:
    raise ValueError('Supply examples for all five documented categories.')
vectorizer = CountVectorizer(token_pattern=r'[a-z0-9]+', lowercase=True)
counts = vectorizer.fit_transform(rows.text)
model = MultinomialNB(fit_prior=False).fit(counts, rows.label)
data = dict(labels=model.classes_.tolist(), vocab=vectorizer.vocabulary_, weights=model.feature_log_prob_.tolist())
(root.parent/'extension/model.json').write_text(json.dumps(data,separators=(',',':')))
