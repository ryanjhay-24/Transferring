import { initializeApp } from "https://www.gstatic.com/firebasejs/10.0.0/firebase-app.js";
import { getFirestore, collection, getDocs } from "https://www.gstatic.com/firebasejs/10.0.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyCNjcXGW7mvVhjAVcFv8MphD943J2Z6x3w",
    authDomain: "growsauyou.firebaseapp.com",
    projectId: "growsauyou",
    storageBucket: "growsauyou.firebasestorage.app",
    messagingSenderId: "668294542285",
    appId: "1:668294542285:web:5f07bc1f8747a12d3d4a84",
    measurementId: "G-8XMRP43PRP"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

let allPlants = [];
let currentCategory = null;
let currentFilters = { search: "", lifespan: "All", sort: "name-asc" };

function toFileName(value) {
    return String(value || "")
        .normalize("NFKC")
        .replace(/\s+/g, " ")
        .trim();
}

function buildNameVariants(rawName) {
    const name = toFileName(rawName);
    if (!name) return [];

    const base = name
        .replace(/\u00A0/g, " ") // NBSP
        .replace(/\s*\/\s*/g, "/")
        .replace(/\s*-\s*/g, "-");

    const parts = base
        .split("/")
        .map(p => p.trim())
        .filter(Boolean);

    const variants = new Set();

    // Full name first
    variants.add(base);

    // If "Orange/Dalandan", try "Orange" and "Dalandan"
    for (const p of parts) variants.add(p);

    // Remove parenthetical scientific names: "Avocado (Persea Americana)" -> "Avocado"
    for (const v of Array.from(variants)) {
        const noParen = v.replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim();
        if (noParen) variants.add(noParen);
    }

    // Also try first word (helps "Orange/Dalandan fruit" -> "Orange")
    for (const v of Array.from(variants)) {
        const firstWord = v.split(" ")[0]?.trim();
        if (firstWord) variants.add(firstWord);
    }

    return Array.from(variants);
}

function buildLocalIconCandidates(category, plantName) {
    const variants = buildNameVariants(plantName);
    if (variants.length === 0) return [];

    const categoryLower = String(category || "").toLowerCase();
    let baseDir = null;
    if (categoryLower.includes("fruit")) baseDir = "../assets/icons/fruits/";
    else if (categoryLower.includes("vegetable")) baseDir = "../assets/icons/vegetable/";
    else if (categoryLower.includes("herb")) baseDir = "../assets/icons/herbs/";
    if (!baseDir) return [];

    const exts = ["png", "PNG", "jpg", "JPG", "jpeg", "JPEG", "jfif", "JFIF", "webp", "WEBP"];

    const candidates = [];
    for (const v of variants) {
        const encoded = encodeURIComponent(v);
        for (const ext of exts) {
            candidates.push(`${baseDir}${encoded}.${ext}`);
        }
    }
    return candidates;
}

function setImgSrcWithFallback(imgEl, candidates, fallbackSrc) {
    let i = 0;
    const tryNext = () => {
        if (i < candidates.length) {
            imgEl.src = candidates[i++];
            return;
        }
        imgEl.onerror = null;
        imgEl.src = fallbackSrc;
    };
    imgEl.onerror = tryNext;
    tryNext();
}

function debounce(func, delay) {
    let timeout;
    return (...args) => {
        clearTimeout(timeout);
        timeout = setTimeout(() => func(...args), delay);
    };
}

async function loadAllPlants() {
    if (allPlants.length > 0) return;
    try {
        const snapshot = await getDocs(collection(db, "plants"));
        allPlants = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        console.log(`Loaded ${allPlants.length} plants`);
    } catch (e) {
        console.error("Firestore error:", e);
    }
}

function renderGrid() {
    const container = document.getElementById("grid-container");
    container.innerHTML = "";

    let filtered = allPlants.filter(plant => {
        if (currentCategory && plant.category !== currentCategory) return false;
        if (currentFilters.search) {
            const term = currentFilters.search.toLowerCase();
            if (!(plant.name || "").toLowerCase().includes(term) &&
                !(plant.scientific_name || "").toLowerCase().includes(term)) return false;
        }
        if (currentFilters.lifespan !== "All" && plant.lifespan !== currentFilters.lifespan) return false;
        return true;
    });

    // Apply sorting
    if (currentFilters.sort === "name-asc") {
        filtered.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    } else if (currentFilters.sort === "name-desc") {
        filtered.sort((a, b) => (b.name || "").localeCompare(a.name || ""));
    }

    if (filtered.length === 0) {
        container.innerHTML = "<p>No plants match your search or filter.</p>";
        return;
    }

    filtered.forEach(plant => {
        const card = document.createElement("div");
        card.className = "mini-card";

        const categoryLower = String(plant.category || "").toLowerCase();
        const categoryFallbackImage = categoryLower.includes("fruit")
            ? "../assets/icons/fruits/plantimg_26.PNG"
            : categoryLower.includes("vegetable")
                ? "../assets/icons/vegetable/plantimg_48.jfif"
                : "../assets/icons/herbs/plantimg_01.png";

        const imgWrap = document.createElement("div");
        imgWrap.className = "mini-card-img";
        const img = document.createElement("img");
        img.alt = plant.name || "";

        const localCandidates = buildLocalIconCandidates(plant.category, plant.name);
        const candidates = plant.image ? [plant.image, ...localCandidates] : localCandidates;
        setImgSrcWithFallback(img, candidates, categoryFallbackImage);

        imgWrap.appendChild(img);
        card.appendChild(imgWrap);

        const h3 = document.createElement("h3");
        h3.textContent = plant.name || "";
        card.appendChild(h3);

        const pSci = document.createElement("p");
        pSci.textContent = plant.scientific_name || "";
        card.appendChild(pSci);

        const pType = document.createElement("p");
        pType.textContent = plant.type || "";
        card.appendChild(pType);

        const pLife = document.createElement("p");
        pLife.textContent = plant.lifespan || "";
        card.appendChild(pLife);

        // When clicked, run showFullDetail
        card.onclick = () => showFullDetail(plant);
        container.appendChild(card);
    });
}

function populatePopupOptions() {
    const plantsInCategory = allPlants.filter(p => p.category === currentCategory);
    const uniqueLifespan = [...new Set(plantsInCategory.map(p => p.lifespan).filter(Boolean))].sort();

    const select = document.getElementById("popup-lifespan");
    select.innerHTML = '<option value="All">All Plants</option>' +
        uniqueLifespan.map(l => `<option value="${l}">${l}</option>`).join('');
}

window.filterPlants = async function (category) {
    currentCategory = category;
    currentFilters = { search: "", lifespan: "All", sort: "name-asc" };

    document.querySelector(".welcome-section").style.display = "none";
    document.querySelector(".text").style.display = "none";
    document.getElementById("category-menu").style.display = "none";
    document.getElementById("plant-grid").style.display = "block";
    document.getElementById("plant-detail").style.display = "none";

    await loadAllPlants();
    populatePopupOptions();
    renderGrid();

    // Live search
    const searchInput = document.getElementById("live-search");
    searchInput.value = "";
    searchInput.oninput = debounce(() => {
        currentFilters.search = searchInput.value.trim();
        renderGrid();
    }, 200);
};

window.clearFilters = function () {
    currentFilters = { search: "", lifespan: "All", sort: "name-asc" };
    document.getElementById("live-search").value = "";
    renderGrid();
};

// Popup functions
const popup = document.getElementById("filter-popup");

document.getElementById("filter-btn").addEventListener("click", () => {
    document.getElementById("popup-lifespan").value = currentFilters.lifespan;
    document.getElementById("popup-sort").value = currentFilters.sort;
    popup.style.display = "flex";
});

window.closePopup = function () {
    popup.style.display = "none";
};

window.applyFilters = function () {
    currentFilters.lifespan = document.getElementById("popup-lifespan").value;
    currentFilters.sort = document.getElementById("popup-sort").value;
    popup.style.display = "none";
    renderGrid();
};

// Close popup when clicking outside
popup.addEventListener("click", (e) => {
    if (e.target === popup) closePopup();
});

window.showMenu = function () {
    document.querySelector(".welcome-section").style.display = "flex";
    document.querySelector(".text").style.display = "block";
    document.getElementById("category-menu").style.display = "flex";
    document.getElementById("plant-grid").style.display = "none";
    document.getElementById("plant-detail").style.display = "none";
};

window.showGrid = function () {
    document.querySelector(".welcome-section").style.display = "none";
    document.querySelector(".text").style.display = "none";
    document.getElementById("plant-grid").style.display = "block";
    document.getElementById("plant-detail").style.display = "none";
    renderGrid();
};

window.showFullDetail = function (plant) {
    const categoryQuery = currentCategory ? `&category=${encodeURIComponent(currentCategory)}` : "";
    window.location.href = `plant-info.html?name=${encodeURIComponent(plant.name)}${categoryQuery}`;
};

document.addEventListener("DOMContentLoaded", async () => {
    await loadAllPlants();
    const params = new URLSearchParams(window.location.search);
    const category = params.get("category");
    if (category) {
        filterPlants(category);
    }
});