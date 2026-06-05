# SketchUp Ruby extension (BI-X4)

Use the same authenticated `GET` as the Revit add-in to download a pinned `export.ifc` and import with the native importer (SketchUp Pro) or open in an intermediate tool.

- **URL**: `/api/v1/designs/{designId}/versions/{versionId}/export.ifc`
- **Headers**: `Authorization: Bearer <token>`

Place a minimal `lamna_import.rb` loader here that runs `UI.openURL` to a pre-signed path or streams via `Net::HTTP` if you embed a token. This directory is a stub — ship the real `.rb` in a follow-up.
