"""FastAPI server for the browser-based solder segmentation annotator."""

import json
import os
from pathlib import Path
from typing import List

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from shapely.geometry import Polygon
from shapely.validation import make_valid


# Keep paths configurable so the application can run on any machine.
BASE_DIR = Path(__file__).resolve().parent
IMAGE_DIR = Path(
    os.getenv(
        "SEGMENTATION_IMAGE_DIR",
        str(BASE_DIR / "detector_training_resized_512" / "images"),
    )
).expanduser()
LABEL_DIR = Path(
    os.getenv("SEGMENTATION_LABEL_DIR", str(IMAGE_DIR.parent / "seg_labels"))
).expanduser()
LABEL_DIR.mkdir(parents=True, exist_ok=True)

SUPPORTED_IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg"}
AVAILABLE_LABELS = ["SMD", "TH", "TP"]

app = FastAPI(title="Solder Segmentation Annotator")
app.mount("/static", StaticFiles(directory=BASE_DIR / "static"), name="static")


class Segment(BaseModel):
    """One labeled exterior polygon and its optional interior holes."""

    label: str
    exterior: List[List[float]]
    holes: List[List[List[float]]]


class Annotation(BaseModel):
    """Annotation payload sent by the browser when an image is saved."""

    image_name: str
    segments: List[Segment]


def safe_image_path(image_name: str) -> Path:
    """Resolve an image name while preventing path traversal."""
    image_path = (IMAGE_DIR / Path(image_name).name).resolve()
    if image_path.parent != IMAGE_DIR.resolve():
        raise HTTPException(status_code=400, detail="Invalid image name")
    return image_path


def label_path_for(image_name: str) -> Path:
    """Return the JSON label path corresponding to an image filename."""
    return LABEL_DIR / f"{Path(image_name).stem}.json"


@app.get("/")
def root() -> RedirectResponse:
    """Open the single-page annotation interface."""
    return RedirectResponse(url="/static/index.html")


@app.get("/images")
def list_images() -> list[dict[str, object]]:
    """List supported images and whether each already has a label file."""
    if not IMAGE_DIR.is_dir():
        return []

    return [
        {"name": image.name, "has_label": label_path_for(image.name).exists()}
        for image in sorted(IMAGE_DIR.iterdir())
        if image.is_file() and image.suffix.lower() in SUPPORTED_IMAGE_EXTENSIONS
    ]


@app.get("/image/{image_name}")
def get_image(image_name: str) -> FileResponse:
    """Serve one image from the configured image directory."""
    image_path = safe_image_path(image_name)
    if not image_path.is_file():
        raise HTTPException(status_code=404, detail="Image not found")
    return FileResponse(image_path)


@app.get("/label/{image_name}")
def get_label(image_name: str) -> JSONResponse:
    """Load an image's labels, returning an empty annotation when none exists."""
    safe_image_path(image_name)
    label_file = label_path_for(image_name)
    if not label_file.is_file():
        return JSONResponse({"image_name": image_name, "segments": []})

    try:
        return JSONResponse(json.loads(label_file.read_text(encoding="utf-8")))
    except (OSError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=500, detail="Could not read label file") from exc


@app.get("/available-labels")
def get_available_labels() -> dict[str, list[str]]:
    """Return the labels available in the annotation UI."""
    return {"labels": AVAILABLE_LABELS}


@app.post("/save")
def save_annotation(annotation: Annotation) -> dict[str, str]:
    """Validate polygon geometry, associate holes, and save the annotation."""
    image_path = safe_image_path(annotation.image_name)
    if not image_path.is_file():
        raise HTTPException(status_code=404, detail="Image not found")

    exteriors: list[dict[str, object]] = []
    holes: list[list[list[float]]] = []

    # Keep valid exterior polygons and collect holes for a later containment pass.
    for segment in annotation.segments:
        if segment.label not in AVAILABLE_LABELS:
            raise HTTPException(status_code=422, detail=f"Unknown label: {segment.label}")
        if len(segment.exterior) >= 3:
            exteriors.append({"label": segment.label, "exterior": segment.exterior, "holes": []})
        holes.extend(hole for hole in segment.holes if len(hole) >= 3)

    valid_exteriors: list[tuple[Polygon, dict[str, object]]] = []
    for exterior in exteriors:
        polygon = make_valid(Polygon(exterior["exterior"]))
        if isinstance(polygon, Polygon) and not polygon.is_empty:
            valid_exteriors.append((polygon, exterior))

    # Attach each hole to the first exterior containing its centroid.
    for hole_coords in holes:
        hole_polygon = make_valid(Polygon(hole_coords))
        if hole_polygon.is_empty:
            continue
        for exterior_polygon, exterior in valid_exteriors:
            if exterior_polygon.contains(hole_polygon.centroid):
                exterior["holes"].append(hole_coords)  # type: ignore[union-attr]
                break

    output = {"image_name": annotation.image_name, "segments": exteriors}
    label_file = label_path_for(annotation.image_name)
    label_file.write_text(json.dumps(output, indent=4), encoding="utf-8")
    return {"status": "saved"}
