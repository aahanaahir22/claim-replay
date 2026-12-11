"""Reproduce the report snapshots from the pinned ComCat CSV."""
import csv
import hashlib
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
source_file = root / 'evaluation/usgs-source.csv'
source_hash = hashlib.sha256(source_file.read_bytes()).hexdigest()
expected_hash = 'ca9e767093b5340bfd99c855714d73a2e9b993e05f353557893d8b19abcd58b9'
if source_hash != expected_hash:
    raise SystemExit(f'Source checksum mismatch: {source_hash}')

with source_file.open(newline='', encoding='utf8') as source:
    events = sorted(csv.DictReader(source), key=lambda row: (row['time'], row['id']))[:40]
original = [
    {'id': row['id'], 'date': row['time'][:10], 'depthKm': float(row['depth'])}
    for row in events
]
assert len(original) == len({row['id'] for row in original}) == 40
revised_ids = [row['id'] for row in original if row['depthKm'] > 70][:4]
assert len(revised_ids) == 4
simulated = [dict(row, depthKm=8) if row['id'] in revised_ids else row for row in original]

def save(name, data):
    body = (json.dumps(data, separators=(',', ':')) + '\n').encode()
    (root / 'public/data' / name).write_bytes(body)
    return hashlib.sha256(body).hexdigest()

manifest = {
    'dataset': 'USGS ANSS Comprehensive Earthquake Catalog (ComCat)',
    'source': 'https://earthquake.usgs.gov/fdsnws/event/1/query?format=csv&starttime=2025-01-01&endtime=2025-02-01&minmagnitude=5&eventtype=earthquake&orderby=time-asc',
    'documentation': 'https://earthquake.usgs.gov/data/comcat/data-eventterms.php',
    'terms': 'https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits',
    'sourceSha256': source_hash,
    'selection': 'First 40 earthquake events of magnitude 5.0 or higher ordered by UTC event time and ID in the pinned January 2025 query. Retains event ID, UTC date and depth in km.',
    'correction': 'Simulated only. Set depths to 8 km for the first four events originally deeper than 70 km. Keep IDs, dates and event count unchanged.',
    'revisedIds': revised_ids,
    'before': save('quakes-original.json', original),
    'after': save('quakes-simulated.json', simulated)
}
save('quakes-manifest.json', manifest)
for name, rows in [('original', original), ('simulated', simulated)]:
    print(name, len(rows), sum(row['depthKm'] <= 10 for row in rows), sum(row['depthKm'] <= 70 for row in rows))
