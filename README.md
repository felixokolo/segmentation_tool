# Solder Segmentation Annotation Tool

A lightweight FastAPI web application for creating and reviewing polygon segmentation labels on solder-joint images.

The interface lets you browse available images, draw exterior polygons, add holes, assign labels, and save the resulting annotations as JSON. Polygon holes are validated and associated with their containing exterior polygon before they are written to disk.

## Features

- FastAPI backend with a simple browser-based UI
- Canvas-based polygon annotation workflow
- Exterior, hole, and erase modes
- Configurable labels (`SMD`, `TH`, and `TP` by default)
- Visual indication of labeled and unlabeled images
- JSON annotation storage compatible with the image filename
- Automatic geometry validation using Shapely

## Interface preview

The annotation interface provides an image browser, drawing toolbar, canvas, and label selection controls.

![Segmentation annotation interface](Sample1.jpeg)

![Annotation workflow](Sample2.jpeg)

## Project layout

```text
.
├── server.py                         # FastAPI application and annotation API
├── static/
│   ├── index.html                     # Web UI
│   ├── script.js                      # Canvas and annotation logic
│   └── styles.css                     # UI styles
├── detector_training_resized_512/
│   ├── images/                        # Local image dataset (not committed)
│   └── seg_labels/                    # Local annotation output (not committed)
└── README.md
```

Large datasets and generated annotations are intentionally excluded from the repository. A single small sample image and its matching JSON label are retained as a GitHub example.

## Requirements

- Python 3.10 or newer
- FastAPI
- Uvicorn
- Pydantic
- Shapely

Install the dependencies in a virtual environment:

```bash
python -m venv .venv
# Windows PowerShell
.\.venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install fastapi uvicorn pydantic shapely
```

## Configuration

Before starting the server, update `IMAGE_DIR` in `server.py` to point to the image directory on your machine. The application expects the labels directory to sit beside `images`, for example:

```text
detector_training_resized_512/
├── images/
└── seg_labels/
```

The server creates `seg_labels` automatically when it does not already exist. For a reusable setup, replace the current machine-specific `IMAGE_DIR` value with a path appropriate to your environment.

## Run locally

From the project directory:

```bash
python -m uvicorn server:app --reload --host 127.0.0.1 --port 8000
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000) in a browser.

## Annotation workflow

1. Add or point `IMAGE_DIR` at a directory containing PNG, JPG, or JPEG images.
2. Start the FastAPI server.
3. Select an image from the sidebar.
4. Select a label, then use **Exterior** to draw the outer polygon.
5. Use **Hole** to draw interior cut-outs when needed.
6. Use **Erase** to remove an annotation.
7. Select **Save** to write `<image-name>.json` into the labels directory.

The saved JSON contains the source image name and a list of labeled segments with exterior coordinates and optional holes.

## API endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/` | Redirects to the annotation UI |
| `GET` | `/images` | Lists available images and label status |
| `GET` | `/image/{image_name}` | Serves an image |
| `GET` | `/label/{image_name}` | Loads an image's saved labels |
| `GET` | `/available-labels` | Returns configured labels |
| `POST` | `/save` | Validates and saves an annotation |

## Notes

- Image and dataset paths are local configuration and are not portable between machines.
- Dataset files are ignored by Git to avoid accidentally committing large or sensitive image collections.
- The included sample files are for demonstrating repository structure only; replace them with your own data for real annotation work.

## License

No license has been selected yet. Add a `LICENSE` file before distributing the project publicly.
