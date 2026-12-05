# Catalogue photograph registration

The span describes the area depicted by a **specific render rendition**, not a board's order size. Keys are content-addressed snapshot filenames. A different upload, including one on the same catalogue record, is unregistered until independently verified. Explicit per-face sample dimensions take precedence.

## Fine Touch SF 701 Celtic Oak

- [Product specification](https://finetouch.co.in/decorative-laminate/woodgrains-sf/sf-701/): nominal 1200 x 2400 mm sheet, 1 mm, suede finish.
- [Manufacturer full-sheet catalogue](https://finetouch.co.in/res/finetouch-fs25.pdf#page=49): page 49 labels Design 701 as a full-sheet view and lists SF 701. The [supplier rendition](https://finetouch.co.in/images/product/banner/sf-701_bnr_1553608631.jpg) includes marginally more image area than that layout.
- At 578 x 1400 pixels, the printed sheet panel occupies (97,44) to (543,935), excluding captions. Compare at 256 x 512 with the 1600 x 3200 Lamna render photograph. Of 63 local landmarks on a 7 x 9 grid, 62 had normalized correlation greater than .85. Register alternating landmarks along each axis, then evaluate the held-out points. The estimated photograph spans 1.0209 sheet widths by 1.0179 sheet heights; held-out error stayed under one comparison pixel per axis. The resulting default is approximately **1225 x 2443 mm**. It is not a measurement of a physical sample.
- The half-height grain repeat is visible in both the manufacturer layout and the supplied artwork. It is not evidence for shrinking the image span. No band assignment, edge profile, gloss, roughness or relief amplitude was derived from these photographs.
- The [Fine Touch product placement guide](https://www.mahavirwood.com/images/15.pdf#page=11) has no edgeband code in row 228 (701 SF). Row 227 (701 AW) is a different surface. Do not infer a matching tape or radius from the face SKU. For physical comparison, record the installed tape, a scale in the plane of the sheet, and the finished edge under side lighting.
- The original 512 x 1024 Celtic Oak JPEG also matches page 49: 156 spatially held-out keypoints within 3 pixels on an 892 x 1782 reference, covering 91% of the image width and 95% of its height. Its estimated span, 1223 x 2445 mm, agrees with the render WebP registration to within 3 mm. Both identified renditions use the same span; pinned jobs keep their original bytes.

## Examined but unregistered

- **SF 702 Butterscotch Oak:** the supplied photo shares landmarks with SF 701, but the full-sheet guide does not label that layout as 702. Similar artwork is not proof of the physical print scale.
- **HW 712 Athena Walnut:** page 59 is a labelled full-sheet view. Neither the feature match nor a multiscale crop match of the supplied 660 x 1720 JPEG passed held-out checks. Do not use the fitted dimensions.
- **SF 716 American Walnut:** the supplied JPEG is 470 x 990. No labelled layout for 716 was found in the 113-page full-sheet guide. The published board size alone is insufficient.

Run the native UV regression with Blender in background mode and `--python-exit-code 1 -P server/test/rendering/catalogue-span.blender.py`. It measures a physical face against its UV extent for registered, unknown and manually sized photographs.
