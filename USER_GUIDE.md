# Lamna Design – User Guide for Beginners

Lamna Design is an interior and cabinet design tool. You can create floor plans, place cabinets, draw walls, add doors and windows, and export cutlists for manufacturing.

---

## 1. Getting Started

### Step 1: Run the application

```bash
npm start
```

Then open your browser and go to **http://localhost:4200/** (or the port shown in the terminal).

### Step 2: Log in

- You’ll see the **Lamna Design** login screen.
- Default test credentials:
  - **Phone:** 9999999999  
  - **Password:** 000000
- Click **Sign in**.

---

## 2. Main Screen Overview

After login you’ll see:

| Area | What it does |
|------|--------------|
| **Left panel** | Catalog of cabinet types and Build Module tab |
| **Center** | Floor plan canvas (top-down view) |
| **Right panel** | 3D preview and properties when something is selected |
| **Bottom** | Cutlist (list of panels to cut) |
| **Top toolbar** | Undo, Redo, Draw tools, Save, Export, Logout |

---

## 3. Adding Cabinets

### Bring a SketchUp model into a room

1. In SketchUp Pro or Studio, open the component or scene you want to bring over. Choose **File → Export → 3D Model → GLTF Binary (.glb)**. To place pieces independently, export them separately. [SketchUp’s GLB export guide](https://help.sketchup.com/en/sketchup/working-gltf-files)
2. In Lamna Design, select the destination room. Open **Components → Import SketchUp model** and choose the GLB. The importer reads width, depth and height in millimetres from the mesh, including nested component transforms.
3. Check the dimensions and name, then click **Place in [room]**. Open **Outliner → [room] → Furniture and appliances** to adjust the model centre, elevation or rotation. Click **Save**.

The model keeps its embedded materials and textures. Lamna uses its own scene cameras and lighting. Imported pieces appear as furniture in the room and in renders. Build a Lamna cabinet separately when you need editable panels, drilling or a factory cutlist. You can reuse your import in your personal catalogue under **Decor**.

### From the catalog

1. Click the **Catalog** tab (left panel).
2. You’ll see cabinet types: Base Unit, Wall Unit, Corner Unit, Open Unit, and any custom modules.
3. **Drag** a cabinet from the list and **drop** it onto the floor plan.
4. It will snap to the grid.

### From Build Module (custom cabinets)

1. Click the **Build Module** tab.
2. Add panels one by one:
   - Choose **Type** (Left Panel, Shelf, Drawer Front, etc.).
   - Enter **Name**, **Width**, **Length**, **Thickness**, **Copies**, **Material**.
   - Click **Add Panel**.
3. Repeat until your cabinet is defined.
4. Enter a **Module name** and default **Width**, **Height**, **Depth**.
5. Click **Save as Module**.
6. The new module appears in the Catalog tab and can be dragged onto the floor plan.

---

## 4. Working with the Floor Plan

### Navigation

- **Scroll** – Zoom in/out  
- **Right-click + drag** – Pan the view  
- **Left-click + drag** on a cabinet – Move it  

### Selecting a cabinet

- Click a cabinet on the floor plan.
- Its **Properties** appear in the right panel.
- You can change **Width**, **Height**, **Depth**, **Shelves**, **Drawers**, **Material**.
- Use **Rotate 90°** to turn it.
- Press **Delete** or **Backspace** to remove it.

---

## 5. Drawing Walls

1. Click **Draw Walls** in the toolbar.
2. Click on the canvas to add wall points.
3. Click **Finish Walls** when done (or **Cancel** to stop).
4. Walls form the room outline and cabinets can snap to them.

---

## 6. Doors, Windows, Columns & Beams

### Doors and windows

1. Click **Door** or **Window** in the Draw section.
2. Click on a wall to place it.
3. In **Top view**: click near a wall (it will snap to it).
4. In **Front/Left/Right/Back views**: click directly on the wall face.

### Columns

1. Click **Column**.
2. Click on the floor plan where you want the column.

### Beams

1. Click **Beam**.
2. Click once for the start point.
3. Click again for the end point.

### Cancel draw mode

- Click **Cancel** next to the draw tools to exit.

---

## 7. Different Views

Use the **Views** buttons to switch (hover to see the view name):

| Button | View | Description |
|--------|------|-------------|
| **T** | Top | Floor plan (default) |
| **F** | Front | Front wall elevation |
| **R** | Right | Right wall elevation |
| **B** | Back | Back wall elevation |
| **L** | Left | Left wall elevation |
| **B** | Bottom | Ceiling plan |

*Note: Both "Back" and "Bottom" use the letter B. Hover over each button to see which is which.*

- **Top view** – Place cabinets, draw walls, doors, windows, columns, beams.
- **Elevation views** – See walls with doors and windows; place doors/windows by clicking on the wall.

---

## 8. Saving & Exporting

- **Save** – Saves the design (to the server or local storage).
- **Export Cutlist** – Downloads a CSV of all panels to cut (for manufacturing).

---

## 9. Selecting & Editing Doors, Windows, Columns, Beams

- **Click** on a door, window, column, or beam to select it.
- The **Properties** panel shows editable fields (e.g. door/window width, height).
- Use **Delete** or **Backspace** to remove the selected element.
- Or click **Delete Door/Window/Column/Beam** in the properties panel.

## 10. Duplicate & Copy/Paste

- **Select a cabinet** on the floor plan.
- Click **Duplicate** in the properties panel, or use **Ctrl+C** then **Ctrl+V**.
- The copy is placed slightly offset from the original.

## 11. Zoom to Fit

- Click the **Fit** button in the toolbar to zoom and pan so the entire design fits in view.

## 11a. Design Name

- Edit the **design name** in the input next to "Lamna Design" in the toolbar.
- The name is used when saving and when exporting the floor plan.

## 11b. Export Floor Plan

- Click **Export Plan** to download the current floor plan view as a PNG image.

## 11c. Grid Toggle

- Click **Grid** to show or hide the grid on the floor plan.

## 11d. Room Dimensions

- When walls exist, the room size (width × depth in mm) is shown in the bottom-right of the canvas.

## 12. Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| **Ctrl+Z** | Undo |
| **Ctrl+Shift+Z** or **Ctrl+Y** | Redo |
| **Ctrl+C** | Copy selected cabinet |
| **Ctrl+V** | Paste copied cabinet |
| **Delete** or **Backspace** | Delete selected cabinet, door, window, column, or beam |

---

## 13. Tips for New Users

1. Start with the **Top view** and add a few cabinets from the Catalog.
2. Use **Draw Walls** to define the room before placing cabinets.
3. Use **Build Module** when you need a cabinet that isn’t in the catalog.
4. Switch to **Front** or **Right** view to add doors and windows on walls.
5. Use **Undo** if you make a mistake.
6. **Export Cutlist** when you’re ready to get the list of panels to manufacture.

---

## 14. Need Help?

- Check the bottom-right hints on the canvas (e.g. “Scroll: zoom”, “Right-drag: pan”).
- The 3D preview on the right shows how your design looks in 3D.
- Custom modules appear with a “Custom” label in the Catalog.
