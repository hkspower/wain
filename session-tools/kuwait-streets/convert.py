"""Kuwait's street lines from an Overpass answer, in local metres.

    python3.13 convert.py [kuwait-osm-raw.json]

Writes kuwait-street-lines.json (one record per OSM way, with its points) and
kuwait-street-lines.csv (the same columns without the points), and prints how many
street pieces and how many km there are of each street type.

The flat map is the one the kuwait-render-data skill uses: metres east and north of
Kuwait City centre (29.37 N, 47.975 E),
    x = R cos(29.37 deg) (lon - 47.975 deg),  y = R (lat - 29.37 deg),  R = 6371008.8 m.
Data (c) OpenStreetMap contributors.
"""
import csv, json, math, re, sys

R = 6371008.8
LAT0, LON0 = 29.37, 47.975
KX = R * math.cos(math.radians(LAT0))
# motorway = motorway, trunk = expressway, primary and secondary = arterial,
# tertiary = city-street, the rest = local-street. A _link road takes its parent's type.
TYPES = {"motorway": "motorway", "trunk": "expressway", "primary": "arterial", "secondary": "arterial", "tertiary": "city-street"}
ARABIC = re.compile(r"[\u0600-\u06FF]")
COLUMNS = ["osm_id", "name_en", "name_ar", "route_no", "osm_class", "street_type", "lanes", "speed_kmh", "one_way", "bridge", "tunnel", "lit", "length_m"]


def number(text):
    """The first whole number in a tag value such as '3', '80' or '80 km/h'; None if there is none."""
    m = re.search(r"\d+", text or "")
    return int(m.group()) if m else None


def speed(text):
    v = number(text)
    if v is None:
        return None
    return round(v * 1.609344) if "mph" in (text or "").lower() else v


def convert(way):
    tags = way.get("tags", {})
    cls = tags.get("highway", "")
    name = tags.get("name", "")
    pts = [(KX * math.radians(p["lon"] - LON0), R * math.radians(p["lat"] - LAT0)) for p in way.get("geometry", []) if p]
    length = sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(pts, pts[1:]))
    one_way = tags.get("oneway") in ("yes", "true", "1", "-1") or (
        tags.get("oneway") != "no" and (cls.startswith("motorway") or tags.get("junction") in ("roundabout", "circular")))
    return {
        "osm_id": way["id"],
        # A plain 'name' goes to the column of the script it is written in.
        "name_en": tags.get("name:en") or ("" if ARABIC.search(name) else name),
        "name_ar": tags.get("name:ar") or (name if ARABIC.search(name) else ""),
        "route_no": tags.get("ref", ""),
        "osm_class": cls,
        "street_type": TYPES.get(cls[:-5] if cls.endswith("_link") else cls, "local-street"),
        "lanes": number(tags.get("lanes")),
        "speed_kmh": speed(tags.get("maxspeed")),
        "one_way": bool(one_way),
        "bridge": tags.get("bridge", "no") != "no",
        "tunnel": tags.get("tunnel", "no") != "no",
        "lit": {"yes": True, "no": False}.get(tags.get("lit")),
        "length_m": round(length, 1),
        "points_m": [[round(x, 1), round(y, 1)] for x, y in pts],
    }


def main(path):
    with open(path, encoding="utf-8") as fh:
        raw = json.load(fh)
    if raw.get("remark"):
        print("Overpass remark:", raw["remark"])
    ways = [convert(w) for w in raw.get("elements", []) if w.get("type") == "way" and w.get("geometry")]
    with open("kuwait-street-lines.json", "w", encoding="utf-8") as fh:
        json.dump(ways, fh, ensure_ascii=False, separators=(",", ":"))
    with open("kuwait-street-lines.csv", "w", encoding="utf-8", newline="") as fh:
        out = csv.DictWriter(fh, fieldnames=COLUMNS, extrasaction="ignore")
        out.writeheader()
        out.writerows(ways)
    print(f"{len(ways)} street pieces, {sum(w['length_m'] for w in ways) / 1000:.1f} km in all")
    for kind in ("motorway", "expressway", "arterial", "city-street", "local-street"):
        some = [w for w in ways if w["street_type"] == kind]
        print(f"  {kind:<13} {len(some):>7} pieces  {sum(w['length_m'] for w in some) / 1000:>9.1f} km")
    return ways


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "kuwait-osm-raw.json")
