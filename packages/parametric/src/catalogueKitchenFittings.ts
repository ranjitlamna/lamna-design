/** Article numbers transcribed from the supplied Hettich OEM May 2026 and Ebco MRP June 2026 lists. */
export const catalogueKitchenFittings = [
  ['Hettich', 'hw-corner', 'Magic Corner', [
    ['9346281', '608 × 455 × 584 mm'],
    ['9381098', 'Orta universal frame · DW450 · order shelf 9381114 separately'],
    ['9381114', 'Orta shelf set · DW450'],
    ['9221242', 'Moving Corner chrome basket'],
  ]],
  ['Ebco', 'hw-corner', 'Magic Corner', [
    ['MCM90-L-AT', 'Max 90 · left'], ['MCM90-R-AT', 'Max 90 · right'],
    ['MCDP90', 'Double Pullout'], ['MCDP90G', 'Double Pullout Glass'],
  ]],
  ['Hettich', 'hw-bottle', 'Bottle Pull-Out', [
    ['9385936', 'Cargo Black · 150 mm'], ['9385937', 'Cargo Black · 200 mm'],
    ['9385938', 'Cargo Black · 240 mm'], ['9385939', 'Cargo Black · 300 mm'],
    ['9161045', 'Cargo IQ 200 · 150 mm'], ['9161046', 'Cargo IQ 200 · 200 mm'], ['9161047', 'Cargo IQ 200 · 300 mm'],
    ['9191703', 'Cargo IQ 300 · 150 mm'], ['9191708', 'Cargo IQ 300 · 200 mm'],
    ['9247908', 'Cargo IQ 300 · 240 mm'], ['9191711', 'Cargo IQ 300 · 300 mm'],
  ]],
  ['Ebco', 'hw-bottle', 'Bottle Pull-Out', [100, 150, 200, 250].flatMap(size => [
    [`BPO2SC2-${size}`, `Solid base · ${size + 50} mm cabinet`],
    [`BPO2SC2G-${size}-AT`, `Glass · ${size + 50} mm cabinet`],
  ])],
  ['Hettich', 'hw-spice', 'Spice Pull-Out', [
    ['9385940', 'Cargo Black · 150 mm'], ['9385941', 'Cargo Black · 200 mm'], ['9385942', 'Cargo Black · 300 mm'],
    ['9210439', '3-tier · 150 mm · KA runners'], ['9210441', '3-tier · 200 mm · KA runners'], ['9210442', '3-tier · 300 mm · KA runners'],
  ]],
  ['Ebco', 'hw-spice', 'Side Pull-Out', [
    ['SPOB-4-20-17D', '2-tier · 100 mm basket'], ['SPOB-6-20-17D', '2-tier · 150 mm basket'], ['SPOB-8-20-17D', '2-tier · 200 mm basket'],
    ['SPOB-4-20-21T', '3-tier · 100 mm basket'], ['SPOB-6-20-21T', '3-tier · 150 mm basket'], ['SPOB-8-20-21T', '3-tier · 200 mm basket'],
    ['SPO2', '2-tier organiser'],
  ]],
  ['Hettich', 'hw-lift', 'Lift-Up', [
    ['9347377', 'LiftEase Medium free-stop · 300–400 mm'], ['9347378', 'LiftEase Heavy free-stop · 400–500 mm'],
    ['9347381', 'LiftEase Medium push-to-open · 300–400 mm'], ['9347383', 'LiftEase Heavy push-to-open · 400–500 mm'],
    ['9360546', 'LiftEase Bifold LD1 · 500–600 mm'], ['9327543', 'LiftEase Bifold LD2 · 600–700 mm'],
    ['9381888', 'LiftEase Bifold LD2B · 600–700 mm'], ['9381889', 'LiftEase Bifold LD2C · 600–700 mm'],
    ['9327544', 'LiftEase Bifold L · 700–1040 mm'], ['9327545', 'LiftEase Bifold MD · 700–1040 mm'],
    ['9327546', 'LiftEase Bifold M · 700–1040 mm'], ['9327547', 'LiftEase Bifold H · 700–1040 mm'],
    ['1077875', 'Top Box Lift 90 · left'], ['1077876', 'Top Box Lift 90 · right'], ['9079593', 'Flap Stay Lift Basic'],
  ]],
  ['Ebco', 'hw-lift', 'Lift-Up', [
    ['EFD1-L', 'Eurolift flap · left'], ['EFD1-R', 'Eurolift flap · right'],
    ['EBFD60-L', 'Eurolift bifold · 600 mm · left'], ['EBFD60-R', 'Eurolift bifold · 600 mm · right'],
    ['EBFD72-L', 'Eurolift bifold · 720 mm · left'], ['EBFD72-R', 'Eurolift bifold · 720 mm · right'],
  ]],
  ['Hettich', 'hw-pantry', 'Pantry', [
    ['9383758', 'Iseo Duo frame · 450 mm'], ['9391894', 'Iseo Duo basket set · 450 mm'],
    ['9381009', 'Iseo Duo frame · 600 mm'], ['9381011', 'Iseo Duo basket set · 600 mm'],
    ['9380989', 'Olona 100 kg runner set'], ['9380998', 'Olona frame · 300 mm'], ['9380999', 'Olona frame · 400 mm'],
    ['9381006', 'Olona shelf · 300 mm'], ['9381007', 'Olona shelf · 400 mm'],
  ]],
  ['Ebco', 'hw-pantry', 'Pantry', [45, 60].flatMap(size => [
    [`KPUSC1-${size}`, `Flat base kit · ${size * 10} mm`],
    [`KPUSCG-${size}`, `Glass kit · ${size * 10} mm`],
    [`KPUSC1-${size}M`, `SS304 mechanism · ${size * 10} mm`],
    [`KPUSC1-SSB${size}-12`, `SS304 12-basket set · ${size * 10} mm`],
  ])],
] as const;
