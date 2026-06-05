# Revit add-in (BI-X4)

Pull a pinned IFC for a design version without manual export from the web app.

1. **Auth**: use a personal access token (same as API) in the add-in config.
2. **Endpoint** (see server): `GET /api/v1/designs/{designId}/versions/{versionId}/export.ifc` with `Authorization: Bearer …`.
3. **Link**: in Revit, use the returned STEP file as a new link (Insert → Link IFC) or your preferred workflow.

`versionId` is a `DesignVersion.id` from `GET /api/v1/designs/{id}/versions`. Cache with the response `ETag`.

This folder is a placeholder for a C# Revit 2024+ add-in project; the HTTP contract is stable in `server/src/routes/v1/ifc.ts`.
