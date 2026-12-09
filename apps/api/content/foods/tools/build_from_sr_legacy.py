"""
Build content/foods/foods.v1.json from the curated selection and the USDA SR Legacy CSV
download (https://fdc.nal.usda.gov/download-datasets, "SR Legacy", April 2018, CSV).

Usage (from apps/api):
  python -I content/foods/tools/build_from_sr_legacy.py <dir with food.csv, food_nutrient.csv> \
      content/foods/sr-legacy-selection.v1.json content/foods/foods.v1.json

Values are copied as published per 100 g of edible portion. A nutrient USDA does not
report stays null ("unknown", never 0; CLAUDE.md §9). Oxalate is not in SR Legacy: null.
"""
import csv
import json
import os
import sys

csv_dir, selection_path, out_path = sys.argv[1], sys.argv[2], sys.argv[3]

# Our nutrient key → (USDA nutrient id, unit as published)
NUTRIENTS = {
    'energy_kcal': (1008, 'kcal'),
    'protein_g': (1003, 'g'),
    'carbohydrate_g': (1005, 'g'),
    'fat_g': (1004, 'g'),
    'fiber_g': (1079, 'g'),
    'sugar_g': (2000, 'g'),
    'sodium_mg': (1093, 'mg'),
    'potassium_mg': (1092, 'mg'),
    'phosphorus_mg': (1091, 'mg'),
    'calcium_mg': (1087, 'mg'),
    'water_g': (1051, 'g'),
}
BY_ID = {nid: key for key, (nid, _) in NUTRIENTS.items()}

selection = json.load(open(selection_path, encoding='utf-8'))
wanted = {f['fdcId'] for f in selection['foods']}
if len(wanted) != len(selection['foods']):
    sys.exit('duplicate fdcId in selection')

descriptions = {}
with open(os.path.join(csv_dir, 'food.csv'), encoding='utf-8') as fh:
    for r in csv.DictReader(fh):
        fid = int(r['fdc_id'])
        if fid in wanted:
            descriptions[fid] = r['description']
missing = wanted - descriptions.keys()
if missing:
    sys.exit(f'fdcIds not in SR Legacy: {sorted(missing)}')

values = {fid: {} for fid in wanted}
with open(os.path.join(csv_dir, 'food_nutrient.csv'), encoding='utf-8') as fh:
    for r in csv.DictReader(fh):
        fid = int(r['fdc_id'])
        nid = int(r['nutrient_id'])
        if fid in wanted and nid in BY_ID and r['amount'] != '':
            values[fid][BY_ID[nid]] = float(r['amount'])

foods = []
for f in selection['foods']:
    v = values[f['fdcId']]
    foods.append({
        **f,
        'sourceDescription': descriptions[f['fdcId']],
        'per100g': {key: v.get(key) for key in NUTRIENTS} | {'oxalate_mg': None},
    })

out = {
    'source': selection['source'],
    'sourceVersion': selection['sourceVersion'],
    'units': {key: unit for key, (_, unit) in NUTRIENTS.items()} | {'oxalate_mg': 'mg'},
    'note': 'Per 100 g edible portion, as published by USDA. null = not reported (unknown, never 0).',
    'foods': foods,
}
with open(out_path, 'w', encoding='utf-8', newline='\n') as fh:
    fh.write(json.dumps(out, ensure_ascii=False, indent=1) + '\n')
unknown = sum(1 for f in foods for k, x in f['per100g'].items() if x is None and k != 'oxalate_mg')
print(f'{len(foods)} foods written; {unknown} unreported nutrient values (kept null)')
