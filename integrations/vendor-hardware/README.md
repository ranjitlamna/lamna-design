# Vendor hardware catalogs

Curated starter datasets for the five most common cabinet hardware vendors
served in India + APAC. Each `*.json` follows the same minimal schema so the
LamnaPlus hardware import endpoint accepts them as-is.

| File                | Vendor   | Item count | Coverage                              |
|---------------------|----------|------------|----------------------------------------|
| `hettich.json`      | Hettich  | ~24        | Sensys hinges, Quadro/Actro runners, Topline sliders |
| `hafele.json`       | Häfele   | ~22        | Metalla / Aximat hinges, Matrix runners, Slido systems |
| `blum.json`         | Blum     | ~26        | Clip Top hinges, Tandem/Tandembox/Movento runners, Aventos lift-ups |
| `salice.json`       | Salice   | ~14        | Series 200 hinges, Futura runners |
| `grass.json`        | Grass    | ~14        | Tiomos hinges, Nova Pro runners, Vionaro drawer system |
| `ebco.json`         | Ebco     | ~21        | Concealed hinges, Pro-Track + under-mount runners, sliders, lift-ups, handles |
| `kessebohmer.json`  | Kessebohmer | ~13     | Dispensa larders, LeMans / Magic Corner units, Free Fold lifts, Arena baskets |
| `ozone.json`        | Ozone    | ~18        | OHG hinges, ball-bearing + drawer-system runners, sliders, lift-ups, handles |
| `hettich-drill-dowel.json` | Hettich | ~7 | System 32 hinge/shelf bores, dowels, Minifix/VB drill ops |
| `blum-drill-dowel.json`    | Blum    | ~6 | CLIP top cup bores, EXPANDO dowels, TIP-ON striker bores |

The numbers above are deliberate starter SKUs picked for fitment coverage in
typical residential kitchens + wardrobes; the goal is **good defaults, not a
complete catalog**. Vendors maintain authoritative SKUs; rates and finishes
must be confirmed with the local distributor before quoting.

## Schema

```json
{
  "vendor": "Hettich",
  "items": [
    {
      "sku": "9090634",
      "name": "Sensys 8645i 110° hinge, soft-close",
      "category": "Hinge",
      "subCategory": "Concealed 110°",
      "doorThickness": [16, 23],
      "overlay": "full",
      "finish": "Nickel-plated",
      "softClose": true,
      "priceInr": 280,
      "leadDays": 7,
      "url": "https://www.hettich.com/in/products/9090634"
    }
  ]
}
```

All numeric fields are optional. `category` should be one of
`Hinge | Runner | Handle | Lift | Slider | Lock | Knob | Misc` so the
HardwarePanel grouping stays consistent with the rest of the app.

## Importing into LamnaPlus

```bash
# From the server folder, with a service JWT minted via auth:mint-service-jwt:
TOKEN=$(npm run -s auth:mint-service-jwt -- --org <ORG_ID> --quiet)

for f in ../integrations/vendor-hardware/*.json; do
  echo "Importing $f"
  curl -X POST "$LP_BASE/api/v1/hardware/import" \
       -H "Authorization: Bearer $TOKEN" \
       -H 'Content-Type: application/json' \
       -d @"$f"
done
```

If you don't run LamnaPlus, the HardwarePanel automatically falls back to
this bundled dataset when no LP project link is present. The fallback is
read-only — to edit prices or add SKUs, edit the JSON files and reload.

## Updating SKUs

These files are intentionally checked into the repo so price changes go
through code review. When a vendor publishes a price update:

1. Edit the relevant `*.json` (use 4-space indentation, keep keys ordered).
2. Run `npm test --workspace web -- --run vendor-hardware` to validate the schema.
3. Commit with the vendor name + revision date in the message.
