let zoomScale = 1;
let isDragging = false;
let startX, startY;
let translateX = 0, translateY = 0;

const imgEl = document.getElementById('image-viewer');
const viewportContainer = document.getElementById('viewport-container');
const filmstripContainer = document.getElementById('filmstrip-container');

const controllerButtons = { "1": "A", "2": "B", "3": "X", "4": "Y", "5": "RT" };
const keyboardButtons = { "1": "1", "2": "2", "3": "3", "4": "4", "5": "5" };

// === EXPERIMENTAL ZOOM & PAN LOGIC ===
viewportContainer.addEventListener('wheel', (e) => {
    if (imgEl.src && !imgEl.classList.contains('opacity-0')) {
        e.preventDefault();
        if (e.deltaY < 0) {
            zoomScale *= 1.2;
        } else {
            zoomScale /= 1.2;
        }
        zoomScale = Math.max(1, Math.min(zoomScale, 8));
        if (zoomScale === 1) {
            translateX = 0;
            translateY = 0;
        }
        applyTransformMatrix();
    }
}, { passive: false });

viewportContainer.addEventListener('mousedown', (e) => {
    if (zoomScale <= 1 || !imgEl.src || imgEl.classList.contains('opacity-0')) return;
    isDragging = true;
    startX = e.clientX - translateX;
    startY = e.clientY - translateY;
    viewportContainer.style.cursor = 'grabbing';
});

window.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    translateX = e.clientX - startX;
    translateY = e.clientY - startY;
    applyTransformMatrix();
});

window.addEventListener('mouseup', () => {
    if (isDragging) {
        isDragging = false;
        viewportContainer.style.cursor = zoomScale > 1 ? 'grab' : 'zoom-in';
    }
});

viewportContainer.addEventListener('mouseleave', () => {
    isDragging = false;
});

function applyTransformMatrix() {
    imgEl.style.transform = `translate(${translateX}px, ${translateY}px) scale(${zoomScale})`;
    if (zoomScale > 1) {
        viewportContainer.classList.remove('cursor-zoom-in');
        viewportContainer.style.cursor = isDragging ? 'grabbing' : 'grab';
    } else {
        viewportContainer.style.cursor = 'zoom-in';
    }
}

function resetZoomAndPan() {
    zoomScale = 1;
    translateX = 0;
    translateY = 0;
    applyTransformMatrix();
}

// === INTERACTIVE MOUNT MANAGER ===
document.getElementById('btn-load').addEventListener('click', async () => {
    let res = await eel.python_open_folder()();
    if (res.status === "success") {
        document.getElementById('label-path').innerText = res.path;
        handleStateUpdate(res.state);
    } else if (res.status === "empty") {
        alert("No compatible asset frames detected in current directory module.");
    }
});

// Fungsi sentral penanganan update data state gabungan (Gambar + List Kanan)
function handleStateUpdate(state) {
    resetZoomAndPan();
    if (!state || !state.payload) {
        renderEmptyState();
        return;
    }

    renderMainPayload(state.payload);
    renderVerticalFilmstrip(state.photo_list, state.current_index);
}

function renderMainPayload(payload) {
    document.getElementById('empty-state-text').style.display = "none";
    imgEl.src = payload.img_data;
    imgEl.classList.remove('opacity-0');
    
    document.getElementById('meta-file').innerText = payload.metadata.filename;
    document.getElementById('meta-date').innerText = payload.metadata.date;
    document.getElementById('meta-res').innerText = payload.metadata.res;
    document.getElementById('meta-camera').innerText = payload.metadata.camera;
    document.getElementById('meta-exif').innerText = payload.metadata.specs;
    
    document.getElementById('label-counter').innerText = "INDEX: " + payload.counter;
}

function renderEmptyState() {
    imgEl.src = "";
    imgEl.classList.add('opacity-0');
    filmstripContainer.innerHTML = `<div class="h-full flex items-center justify-center text-center font-mono text-[10px] text-[#222222]">[ queue complete ]</div>`;
    document.getElementById('queue-count').innerText = "0 files";
    
    const emptyEl = document.getElementById('empty-state-text');
    emptyEl.style.display = "flex";
    emptyEl.innerHTML = "<span>[ PIPELINE FEED EMPTY ]</span><span class='text-[10px] text-[#222222]'>All photo data blocks successfully routed to core nodes.</span>";
    document.getElementById('label-counter').innerText = "INDEX: FINISHED";
}

// === NEW: LOGIKA RENDER FILMSTRIP ANTREAN KANAN (SKETSA COMPLIANT) ===
function renderVerticalFilmstrip(list, activeIndex) {
    filmstripContainer.innerHTML = "";
    document.getElementById('queue-count').innerText = `${list.length} files`;

    list.forEach((filename, idx) => {
        const itemCard = document.createElement('div');
        const isActive = idx === activeIndex;

        // Penentuan style berdasar status active (Monochrome HUD high-contrast rules)
        itemCard.className = `p-3 border rounded transition-all duration-100 cursor-pointer font-mono text-xs flex flex-col space-y-1 group select-none ${
            isActive 
            ? 'bg-[#ffffff] border-[#ffffff] text-[#000000]' 
            : 'bg-[#000000] border-[#222222] text-[#71717a] hover:border-[#555555] hover:text-[#ffffff]'
        }`;

        itemCard.innerHTML = `
            <div class="flex justify-between items-center text-[10px] font-bold ${isActive ? 'text-[#000000]/50' : 'text-[#444444] group-hover:text-[#71717a]' }">
                <span>NODE_${String(idx + 1).padStart(3, '0')}</span>
                ${isActive ? '<span class="text-[9px] bg-[#000000] text-[#ffffff] px-1 rounded font-sans tracking-widest">ACTIVE</span>' : ''}
            </div>
            <div class="truncate font-semibold tracking-tight ${isActive ? 'text-[#000000]' : 'text-[#a1a1aa]' }">${filename}</div>
        `;

        // Fitur klik lompat langsung ke foto pilihan (Shortcut Jump)
        itemCard.addEventListener('click', async () => {
            if (idx === activeIndex) return;
            let newState = await eel.python_get_payload_at(idx)();
            handleStateUpdate(newState);
        });

        filmstripContainer.appendChild(itemCard);

        // Auto-scroll otomatis agar item aktif selalu berada di tengah pandangan layar kanan
        if (isActive) {
            itemCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    });
}

// === CORE ACTION ROUTING INTERFACES ===
async function triggerSortAction(key) {
    flashIndicator(key);
    let newState = await eel.python_action_move(key)();
    handleStateUpdate(newState);
}

async function triggerUndo() {
    let newState = await eel.python_action_undo()();
    handleStateUpdate(newState);
}

async function triggerSkip() {
    let newState = await eel.python_action_skip()();
    if(newState === "END") {
        alert("Terminal edge reached. Current file is the final asset element.");
    } else {
        handleStateUpdate(newState);
    }
}

function flashIndicator(key) {
    const nodeBtn = document.getElementById(`node-btn-${key}`);
    const nodeLbl = document.getElementById(`node-lbl-${key}`);
    
    if(nodeBtn && nodeLbl) {
        nodeBtn.style.backgroundColor = "#ffffff";
        nodeBtn.style.color = "#000000";
        nodeBtn.style.borderColor = "#ffffff";
        nodeLbl.style.backgroundColor = "#222222";
        nodeLbl.style.color = "#ffffff";
        
        setTimeout(() => {
            nodeBtn.style.backgroundColor = "#000000";
            nodeBtn.style.color = "#555555";
            nodeBtn.style.borderColor = "#222222";
            nodeLbl.style.backgroundColor = "transparent";
            nodeLbl.style.color = "#a1a1aa";
        }, 180)
    }
}

document.getElementById('btn-undo').addEventListener('click', triggerUndo);
document.getElementById('btn-skip').addEventListener('click', triggerSkip);

document.addEventListener('keydown', (e) => {
    if (["1", "2", "3", "4", "5"].includes(e.key)) {
        triggerSortAction(e.key);
    } else if (e.key === "ArrowLeft") {
        triggerUndo();
    } else if (e.key === "ArrowRight" || e.key === " ") {
        triggerSkip();
    }
});

eel.expose(js_trigger_action);
function js_trigger_action(action) {
    if (["1", "2", "3", "4", "5"].includes(action)) {
        triggerSortAction(action);
    } else if (action === "undo") {
        triggerUndo();
    } else if (action === "next") {
        triggerSkip();
    }
}

eel.expose(js_update_controller);
function js_update_controller(isConnected, deviceName) {
    const statusEl = document.getElementById('controller-status');
    const dotEl = document.getElementById('controller-dot');
    const hintUndo = document.getElementById('hint-btn-undo');
    const hintSkip = document.getElementById('hint-btn-skip');
    
    for (let i = 1; i <= 5; i++) {
        const topHint = document.getElementById(`hint-top-${i}`);
        const sideHint = document.getElementById(`hint-side-${i}`);
        const sideBadge = document.getElementById(`badge-side-${i}`);
        
        if (isConnected) {
            topHint.innerText = `[${controllerButtons[i]}]`;
            sideHint.innerText = `[${controllerButtons[i]}]`;
            sideBadge.style.color = "#ffffff";
            sideBadge.style.borderColor = "#ffffff";
            sideBadge.style.backgroundColor = "#222222";
        } else {
            topHint.innerText = `[${keyboardButtons[i]}]`;
            sideHint.innerText = `[${keyboardButtons[i]}]`;
            sideBadge.style.color = "#444444";
            sideBadge.style.borderColor = "#222222";
            sideBadge.style.backgroundColor = "#111111";
        }
    }

    if (isConnected) {
        statusEl.innerText = `IO LINK: ACTIVE (${deviceName})`;
        dotEl.style.backgroundColor = "#ffffff";
        hintUndo.innerText = "[LB]";
        hintSkip.innerText = "[RB]";
    } else {
        statusEl.innerText = "KEYBOARD STANDBY";
        dotEl.style.backgroundColor = "#555555";
        hintUndo.innerText = "[←]";
        hintSkip.innerText = "[→]";
    }
}