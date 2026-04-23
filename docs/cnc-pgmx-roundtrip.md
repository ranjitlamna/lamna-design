# PGMX round-trip — Lamna ↔ SCM Maestro / Xilog

Status: **WS-P0-03 — depth pass**. The Lamna `.pgmx` envelope is hand-crafted
to import cleanly into SCM/Maestro Xilog and any third-party CAM that reads
the public PGMX 1.x grammar. This document is the contract: anything not
listed here is **not** guaranteed to round-trip.

## File shape

```xml
<?xml version="1.0" encoding="UTF-8"?>
<PGMX xmlns="urn:lamna:pgmx:v1" version="1.0">
  <Meta project="..." author="..." />
  <Panel code="..." material="..." copies="N">
    <Stock L="..." W="..." T="..." />
    <Edges F="..." B="..." L="..." R="..." />
    <Note>...</Note>
    <Machining>            <!-- only when LAMNA_FF_PGMX_FULL=1 -->
      <Outline>...</Outline>
      <Drills face="F" depth="12.5"> <Hole x=".." y=".." dia="5"/> </Drills>
      <Groove face="F" depth="10"> <Path x1=.. y1=.. x2=.. y2=../> </Groove>
      <System32 face="F" y="37" pitch="32" depth="13" dia="5">
        <Run xStart="32" xEnd="..."/>
      </System32>
    </Machining>
  </Panel>
</PGMX>
```

## Op sources

The `<Machining>` block is only emitted when `LAMNA_FF_PGMX_FULL=1` is set on
the server **and** the row's `info` field contains one or more of the
machining ops below. The micro-DSL is parsed by
`parseMachiningOps()` in `@lamna/parametric/cncFormats.ts`.

| Token in `info`                                      | XML emitted             |
|------------------------------------------------------|-------------------------|
| `bore F x=32 y=8 d=5 z=12.5`                         | `<Drills face="F" depth="12.5">` … `dia="5"`  |
| `dado F x1=0 y1=20 x2=580 y2=20 z=10`                | `<Groove face="F" depth="10">` `<Path .../>` |
| `system32 F y=37 d=5 z=13`                           | `<System32 face="F" pitch="32" .../>`        |

Multiple ops can be written into the same `info` separated by `,` or `;`.
Faces are `F` (front) or `B` (back). When **no** bore tokens are present
the writer falls back to four corner connector dowels — preserving the
legacy demo behaviour so existing fixtures keep importing.

## Round-trip contract

1. **Stock + edges** are authoritative: any importer must respect `L`,`W`,`T`
   to drive nesting. Our nesting + label flow uses the same numbers.
2. **Bore grouping**: bores are grouped by `(face, depth, diameter)` and
   emitted as one `<Drills>` block per group so SCM postprocessors only
   pay one tool-change per group.
3. **Coordinates** are panel-local mm with origin at the lower-left of face
   `F`. Face `B` mirrors X (CAM convention).
4. **System-32** rows expand on the importer side; we emit only the row
   spec + start/end, never each hole position.
5. The XML namespace `urn:lamna:pgmx:v1` is intentionally bumped on
   *breaking* changes only. New optional elements are forward-compatible.

## Verifying a fixture

Generate one panel:

```bash
LAMNA_FF_PGMX_FULL=1 npm run -w server build && \
  node -e "import('@lamna/parametric').then(p => process.stdout.write(\
    p.rowToPgmx({panel:'demo',copies:1,thick:18,width:580,length:720,material:'mdf-18',\
    f:'pvc',b:'',l:'pvc',r:'',\
    info:'bore F x=32 y=8 d=5 z=12.5, bore F x=32 y=712 d=5 z=12.5, system32 F y=37 d=5 z=13'},\
    1,{pgmxFull:true}).contents))"
```

Then import the produced `lamna-0001-demo.pgmx` into SCM Maestro 5.5+ /
Xilog Plus and visually confirm the bore + System-32 row layout.

## Out of scope (today)

* G-code generation for the holes — SCM postprocessors derive that.
* Edge-finishing toolpaths — encoded only as `<Edges F=... B=...>` codes.
* Pocketing for hinge cups — author as `dado` ops with the hinge cup
  diameter for now; native `<Pocket>` lands once the catalog tracks
  hinge geometry per SKU.
