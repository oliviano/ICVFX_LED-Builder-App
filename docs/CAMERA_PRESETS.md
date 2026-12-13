# Camera presets file

The cameras and sensor modes offered in the **Camera** tab come from a plain JSON file
that you can edit. There is no in-app editor: change the file, then reload it.

## Where it is

| OS | Path |
|---|---|
| macOS | `~/Library/Application Support/LED Builder/camera-presets.json` |
| Windows | `%APPDATA%\LED Builder\camera-presets.json` |

Quickest way to get there: **Camera → Edit Camera Presets File…** in the menu bar
(or the **Edit File** button at the bottom of the Camera tab). The file is created
from the built-in list the first time the app runs.

## Editing

1. Open the file in any text editor.
2. Add, change or remove entries in the `cameras` list.
3. Save, then choose **Camera → Reload Camera Presets** (Cmd/Ctrl+Shift+R),
   or press **Reload** in the Camera tab. No restart needed.

```json
{
  "cameras": [
    {
      "id": "arri_35",
      "brand": "Arri",
      "name": "Alexa 35",
      "modes": [
        { "id": "og",      "name": "4.6K 3:2 Open Gate", "width": 27.99, "height": 19.22 },
        { "id": "og_16x9", "name": "4.6K 16:9",          "width": 27.99, "height": 15.75 }
      ]
    },
    {
      "id": "my_camera",
      "brand": "Acme",
      "name": "Cine 8K",
      "modes": [
        { "id": "ff", "name": "8K Full Frame", "width": 36.0, "height": 24.0 }
      ]
    }
  ]
}
```

### Fields

| Field | Required | Meaning |
|---|---|---|
| `id` | yes | Unique identifier, saved in project files. Use lowercase letters, digits and `_`. **Do not change the id of a camera that existing projects use.** |
| `brand` | no | Shown before the name in the list ("Arri - Alexa 35"). |
| `name` | yes | Camera model. |
| `modes` | yes | One or more sensor modes (recording formats). The first is the default. |
| `modes[].id` | yes | Unique within the camera. Saved in project files. |
| `modes[].name` | yes | Shown in the Sensor Mode list. |
| `modes[].width`, `modes[].height` | yes | **Active sensor area in millimetres** for that mode (not pixels). Take these from the manufacturer's frame-line / format tool. |

The `_help` entry at the top of the file is ignored by the app.

## Rules and behaviour

- **Custom** ("Manual Setup") is always added by the app; an entry with `"id": "custom"` is ignored.
- Entries with missing fields, non-positive sizes or duplicate ids are skipped, and the app tells you which
  ones when you reload. The valid entries still load.
- If the file is not valid JSON, or contains no usable camera, the app falls back to the built-in list
  until you fix it. Your file is never overwritten.
- If a project uses a camera or mode that is no longer in the file, the project still opens: the camera
  shows as **Custom** with the same sensor size, so framing is unchanged.
- To get the built-in list back, delete the file and restart the app.
- Updating the app does not change your file. New built-in cameras from a later version only appear if
  you delete the file (or copy the new entries in by hand).
- The file is per computer. To share your list with a colleague, send them the file.
