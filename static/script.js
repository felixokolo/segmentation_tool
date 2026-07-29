// =====================================================
// GLOBAL STATE
// =====================================================

const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

let images = [];
let hasLabel = [];
let currentIndex = 0;
let currentElement = null;

const currentImage = new Image();
let scaleFactor = 1;

let mode = "exterior"; // exterior | hole | erase
let drawing = false;

let segments = [];
let currentSegment = null;
let currentPolyline = [];

let availableLabels = [];
let selectedLabel = null;

const labelColors = {};   // Label name -> deterministic display color.


// =====================================================
// INITIALIZATION
// =====================================================

async function init() {
    await fetchLabels();
    await fetchImages();
}

async function fetchLabels() {
    const res = await fetch("/available-labels");
    if (!res.ok) throw new Error("Could not load available labels.");
    availableLabels = (await res.json()).labels;

    generateLabelColors();
    generateLabelButtons();
}

async function fetchImages() {
    const res = await fetch("/images");
    if (!res.ok) throw new Error("Could not load images.");

    const imageDetails = await res.json();
    imageDetails.forEach(image => {
        images.push(image.name);
        hasLabel.push(image.has_label);
    });

    if (images.length === 0) {
        alert("No images found.");
        return;
    }
    renderImageList();
    loadImage();
}


// =====================================================
// LABEL COLORS
// Deterministic color generation per label
// =====================================================

function generateLabelColors() {
    availableLabels.forEach((label, index) => {
        const hue = (index * 137) % 360;  // golden angle spacing
        labelColors[label] = `hsl(${hue}, 80%, 50%)`;
    });
}

function renderImageList() {
    const list = document.getElementById("imageList");
    list.innerHTML = "";

    images.forEach((img, i) => {
        const div = document.createElement("div");
        div.textContent = img;
        div.className = "imageItem " + (hasLabel[i] ? "labeled" : "unlabeled");
        div.onclick = () => loadImage(div, i);
        list.appendChild(div);
        if (i == currentIndex)
        {
            currentElement = div
            currentElement.classList.add("active")
        }
    });
}


// =====================================================
// LABEL BUTTONS
// =====================================================

function generateLabelButtons() {
    const bar = document.getElementById("labelBar");
    bar.innerHTML = "";

    availableLabels.forEach(label => {
        const btn = document.createElement("button");
        btn.textContent = label;

        btn.style.borderBottom = `4px solid ${labelColors[label]}`;

        btn.onclick = () => {
            selectedLabel = label;
            document.querySelectorAll("#labelBar button")
                .forEach(b => b.classList.remove("active"));
            btn.classList.add("active");
        };

        bar.appendChild(btn);
    });
}


// =====================================================
// IMAGE LOADING
// =====================================================

async function loadImage(element = null, i = currentIndex) {
    currentIndex = i;
    segments = [];
    currentSegment = null;
    currentPolyline = [];

    if (currentElement != null) {
        currentElement.classList.remove("active")
    }
    if (element === null)
    {
         const list = document.getElementById("imageList")
         const childrenArray = Array.from(list.children);
         childrenArray.forEach((el) => {
            if (el.textContent == images[currentIndex])
            {
                element = el
            }
         })
    }
    currentElement = element
    if (currentElement !== null)
    {
        currentElement.classList.add("active")
    }
    

    currentImage.src = `/image/${encodeURIComponent(images[currentIndex])}`;

    currentImage.onload = async () => {
        fitImageToScreen();
        await loadSavedLabels();
        redraw();
    };
}

function fitImageToScreen() {
    const maxW = window.innerWidth * 0.95;
    const maxH = window.innerHeight * 0.75;

    scaleFactor = Math.min(
        maxW / currentImage.width,
        maxH / currentImage.height,
        1
    );

    canvas.width = currentImage.width * scaleFactor;
    canvas.height = currentImage.height * scaleFactor;
}

async function loadSavedLabels() {
    const res = await fetch(`/label/${images[currentIndex]}`);
    if (!res.ok) throw new Error("Could not load saved labels.");
    const data = await res.json();

    segments = (data.segments || []).map(seg => ({
        label: seg.label,
        exterior: seg.exterior.map(p => clipToImage(p[0], p[1])),
        holes: seg.holes.map(h =>
            h.map(p => clipToImage(p[0], p[1]))
        )
    }));
}


// =====================================================
// CLIPPING
// =====================================================

function clipToImage(x, y) {
    const maxX = currentImage.width;
    const maxY = currentImage.height;

    return [
        Math.max(0, Math.min(x, maxX)),
        Math.max(0, Math.min(y, maxY))
    ];
}


// =====================================================
// DRAWING
// =====================================================

function redraw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.drawImage(
        currentImage,
        0,
        0,
        currentImage.width * scaleFactor,
        currentImage.height * scaleFactor
    );

    ctx.lineWidth = 2;

    segments.forEach(seg => {
        const color = labelColors[seg.label] || "lime";
        drawExterior(seg.exterior, color);
        seg.holes.forEach(h => drawPolyline(h, "red"));
    });

    if (currentPolyline.length > 1) {
        drawPolyline(currentPolyline, "yellow");
    }
}

function drawExterior(points, color) {
    if (points.length < 2) return;

    ctx.strokeStyle = color;
    ctx.fillStyle = color + "33";  // translucent fill
    ctx.beginPath();

    ctx.moveTo(
        points[0][0] * scaleFactor,
        points[0][1] * scaleFactor
    );

    for (let i = 1; i < points.length; i++) {
        ctx.lineTo(
            points[i][0] * scaleFactor,
            points[i][1] * scaleFactor
        );
    }

    ctx.closePath();
    ctx.stroke();
    // ctx.fill();
}

function drawPolyline(points, color) {
    if (points.length < 2) return;

    ctx.strokeStyle = color;
    ctx.beginPath();

    ctx.moveTo(
        points[0][0] * scaleFactor,
        points[0][1] * scaleFactor
    );

    for (let i = 1; i < points.length; i++) {
        ctx.lineTo(
            points[i][0] * scaleFactor,
            points[i][1] * scaleFactor
        );
    }

    ctx.closePath();
    ctx.stroke();
}


// =====================================================
// ERASE (unchanged logic)
// =====================================================

function lineIntersects(p1, p2, p3, p4) {
    function ccw(a, b, c) {
        return (c[1]-a[1])*(b[0]-a[0]) > (b[1]-a[1])*(c[0]-a[0]);
    }
    return (ccw(p1,p3,p4) !== ccw(p2,p3,p4)) &&
           (ccw(p1,p2,p3) !== ccw(p1,p2,p4));
}

function polyIntersects(poly, stroke) {
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i+1)%poly.length];

        for (let j = 0; j < stroke.length - 1; j++) {
            if (lineIntersects(a,b,stroke[j],stroke[j+1]))
                return true;
        }
    }
    return false;
}

function eraseWithStroke(stroke) {
    segments = segments.filter(seg => {
        if (polyIntersects(seg.exterior, stroke))
            return false;

        seg.holes = seg.holes.filter(h =>
            !polyIntersects(h, stroke)
        );

        return true;
    });
}


// =====================================================
// POINTER EVENTS
// =====================================================

canvas.addEventListener("pointerdown", e => {
    const [x, y] = clipToImage(
        e.offsetX / scaleFactor,
        e.offsetY / scaleFactor
    );

    drawing = true;
    currentPolyline = [[x, y]];
});

canvas.addEventListener("pointermove", e => {
    if (!drawing) return;

    const [x, y] = clipToImage(
        e.offsetX / scaleFactor,
        e.offsetY / scaleFactor
    );

    currentPolyline.push([x, y]);

    if (mode === "erase")
        eraseWithStroke(currentPolyline);

    redraw();
});

canvas.addEventListener("pointerup", () => {
    if (mode !== "erase")
        finalizePolyline();

    drawing = false;
    currentPolyline = [];
});


// =====================================================
// FINALIZE POLYGON
// =====================================================

function finalizePolyline() {
    if (currentPolyline.length < 3) return;
    if (!selectedLabel) {
        alert("Select a label first.");
        return;
    }

    if (mode === "exterior") {
        currentSegment = {
            label: selectedLabel,
            exterior: currentPolyline,
            holes: []
        };
        segments.push(currentSegment);
    } else if (mode === "hole" && currentSegment) {
        currentSegment.holes.push(currentPolyline);
    }
}


// =====================================================
// CONTROLS
// =====================================================

function setMode(newMode) {
    mode = newMode;

    document.querySelectorAll(".toolbar button")
        .forEach(b => b.classList.remove("active"));

    const btn = document.getElementById(
        "mode" + newMode.charAt(0).toUpperCase() + newMode.slice(1)
    );

    if (btn) btn.classList.add("active");
}

document.getElementById("modeExterior").onclick = () => setMode("exterior");
document.getElementById("modeHole").onclick = () => setMode("hole");
document.getElementById("modeErase").onclick = () => setMode("erase");

document.getElementById("nextImage").onclick = () => {
    currentIndex = (currentIndex + 1) % images.length;
    loadImage();
};

document.getElementById("prevImage").onclick = () => {
    currentIndex = (currentIndex - 1 + images.length) % images.length;
    loadImage();
};

document.getElementById("saveBtn").onclick = async () => {
    const res = await fetch("/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image_name: images[currentIndex], segments })
    });

    if (!res.ok) {
        alert("Could not save annotation.");
        return;
    }

    hasLabel[currentIndex] = true;
    renderImageList();
};


// =====================================================
// START
// =====================================================

// Surface startup errors instead of failing silently in the browser console.
init().catch(error => {
    console.error(error);
    alert("The annotation tool could not be initialized.");
});
