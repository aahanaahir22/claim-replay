"""Build the frozen Claim Replay fixture from two official NYC TLC downloads."""
import argparse
import csv
import hashlib
import json
from pathlib import Path
import duckdb

parser = argparse.ArgumentParser()
parser.add_argument("parquet", type=Path)
parser.add_argument("zones", type=Path)
parser.add_argument("--output", type=Path, default=Path("public/data"))
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)

def sha(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()

with args.zones.open(newline="", encoding="utf-8-sig") as stream:
    zone_names = {int(row["LocationID"]): row["Zone"] for row in csv.DictReader(stream)}
assert "JFK" in zone_names[132] and "LaGuardia" in zone_names[138], zone_names

data = duckdb.connect().execute("""
  SELECT CAST(CAST(tpep_pickup_datetime AS DATE) AS VARCHAR), PULocationID,
         CAST(ROUND(fare_amount * 100) AS INTEGER)
  FROM read_parquet(?)
  WHERE tpep_pickup_datetime >= TIMESTAMP '2025-01-15 12:00:00'
    AND tpep_pickup_datetime <  TIMESTAMP '2025-01-15 13:00:00'
    AND PULocationID BETWEEN 1 AND 263 AND fare_amount BETWEEN 0 AND 500
  ORDER BY tpep_pickup_datetime, PULocationID, fare_amount
  LIMIT 384
""", [str(args.parquet)]).fetchall()
assert len(data) == 384
base = [{"id": f"T{i:04}", "date": date, "zone": int(zone), "fareCents": fare}
        for i, (date, zone, fare) in enumerate(data, 1)]
selected = {row["id"] for row in [row for row in base if row["zone"] not in (132, 138)][:12]}
updated = [{**row, "zone": 132} if row["id"] in selected else row for row in base]
assert len(selected) == 12 and sum(r["fareCents"] for r in base) == sum(r["fareCents"] for r in updated)

def save(name, value):
    path = args.output / name
    path.write_text(json.dumps(value, separators=(",", ":")) + "\n")
    return sha(path)

source = "https://d37ci6vzurychx.cloudfront.net/trip-data/yellow_tripdata_2025-01.parquet"
zones = "https://d37ci6vzurychx.cloudfront.net/misc/taxi_zone_lookup.csv"
manifest = {
    "dataset": "NYC TLC January 2025 yellow taxi records",
    "selection": "First 384 eligible pickups from 12:00 to before 13:00 local New York time, 15 January 2025. Eligible rows have a pickup zone 1–263 and fare of USD 0–500.",
    "timezone": "America/New_York",
    "source": source, "sourceSha256": sha(args.parquet),
    "zones": zones, "zonesSha256": sha(args.zones),
    "zoneLabels": {"132": zone_names[132], "138": zone_names[138]},
    "correction": "Simulated correction only. Reclassify the first 12 selected non-airport pickups to JFK zone 132. Trip IDs, dates and fares are unchanged.",
    "before": save("original.json", base), "after": save("simulated.json", updated)
}
save("manifest.json", manifest)
print(json.dumps(manifest, indent=2))
