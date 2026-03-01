
// ============ GLOBAL VARIABLES ============
let selectedFiles = [];
const maxFiles = 20;
const maxFileSize = 50 * 1024 * 1024; // 50MB

// Store conversion results
let conversionResults = {};
let isConverting = false;

// ============ CONCURRENCY SETTINGS ============
let activeProcessingCount = 0;
const logicalProcessors = navigator.hardwareConcurrency || 4;

let conversionQueue = [];
let activeWorkers = new Set();

// ============ ADD THESE GLOBAL VARIABLES ============
let singleConversionQueue = [];        // Queue for single conversions
let isSingleConverting = false;        // Flag for single conversion mode

// ============ PIXEL TRACKING ============
let totalPixels = 0;
let processedPixels = 0;
let pixelProgress = new Map(); // fileName -> pixels processed

// ============ WAIT FOR PAGE TO LOAD ============
document.addEventListener('DOMContentLoaded', function() {
    console.log('Page loaded, initializing...');
    initApp();
});

// ============ INITIALIZE APP ============
function initApp() {
    // Setup file input
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.multiple = true;
    fileInput.accept = 'image/jpeg,image/jpg';
    fileInput.style.display = 'none';
    document.body.appendChild(fileInput);
    
    // Setup event listeners
    setupEventListeners(fileInput);
    
    console.log('App initialized successfully!');
}

// ============ SETUP EVENT LISTENERS ============
function setupEventListeners(fileInput) {
    // Get elements
    const dropzone = document.getElementById('dropzone');
    const clearAllBtn = document.getElementById('clearAllBtn');
    const convertBtn = document.getElementById('convertBtn');
    const cancelBtn = document.getElementById('cancelBtn');
    const downloadAllBtn = document.getElementById('downloadAllBtn');
    
    // Check if elements exist
    if (!dropzone || !clearAllBtn || !convertBtn) {
        console.error('Some elements not found!');
        return;
    }
    
    // Click dropzone to open file selector
    dropzone.addEventListener('click', function() {
        fileInput.click();
    });
    
    // File selected
    fileInput.addEventListener('change', function(event) {
        handleFileSelect(event, fileInput);
    });
    
    // Clear all button
    clearAllBtn.addEventListener('click', clearAllFiles);
    
    // Convert button
    convertBtn.addEventListener('click', startBatchConversion);
    
    // Cancel button
    if (cancelBtn) {
        cancelBtn.addEventListener('click', cancelAllConversions);
    }
    
    // Download all button
    if (downloadAllBtn) {
        downloadAllBtn.addEventListener('click', downloadAllConverted);
    }
    
    // Drag and drop
    setupDragAndDrop(dropzone, fileInput);
}

// ============ DRAG AND DROP ============
function setupDragAndDrop(dropzone, fileInput) {
    dropzone.addEventListener('dragover', function(e) {
        e.preventDefault();
        dropzone.classList.add('active-dropzone');
    });
    
    dropzone.addEventListener('dragleave', function() {
        dropzone.classList.remove('active-dropzone');
    });
    
    dropzone.addEventListener('drop', function(e) {
        e.preventDefault();
        dropzone.classList.remove('active-dropzone');
        
        const files = Array.from(e.dataTransfer.files);
        if (files.length > 0) {
            handleNewFiles(files, fileInput);
        }
    });
}

// ============ FILE SELECTION HANDLER ============
function handleFileSelect(event, fileInput) {
    const files = Array.from(event.target.files);
    handleNewFiles(files, fileInput);
    fileInput.value = ''; // Reset input
}

// ============ HANDLE NEW FILES ============
function handleNewFiles(newFiles, fileInput) {
    let addedCount = 0;
    let duplicateCount = 0;
    let sameNameCount = 0; // New counter for the "same name" edge case
    let limitReachedCount = 0;

    newFiles.forEach(file => {
        const result = validateFile(file);

        if (result.isValid) {
            // 🛑 THE SMART GATEKEEPER:
            // Check if a file with this EXACT name already exists in our list
            const isNameTaken = selectedFiles.some(f => f.name === file.name);

            if (isNameTaken) {
                sameNameCount++;
            } else if (selectedFiles.length < maxFiles) {
                selectedFiles.push(file);
                addedCount++;
            } else {
                limitReachedCount++;
            }
        } else if (result.reason === 'duplicate') {
            duplicateCount++;
        }
    });
    
    // Update UI if files were added
    if (addedCount > 0) {
        updateFilePreviews();
        updateFileCount();
        showPreviewSection();
        updateDropzoneText();
        showMessage(addedCount === 1 ? `Added 1 file` : `Added ${addedCount} files`);
    }

    // Report Duplicates (Exact same file data)
    if (duplicateCount > 0) {
        showError(duplicateCount === 1 
            ? `1 duplicate file ignored` 
            : `${duplicateCount} duplicate files ignored`);
    }

    // Report Same Names (Different files, but same filename)
    if (sameNameCount > 0) {
        showError(sameNameCount === 1
            ? `1 file ignored (name already in list)`
            : `${sameNameCount} files ignored (names already in list)`);
    }

    // Report Limit Overflow
    if (limitReachedCount > 0) {
        showError(`Limit reached: ${limitReachedCount} extra files ignored (max ${maxFiles})`);
    }
}

// ============ VALIDATE SINGLE FILE ============
function validateFile(file) {
    // Check file size - Still shows error immediately
    if (file.size > maxFileSize) {
        showError(`${file.name} is too large (max 50MB)`);
        return { isValid: false, reason: 'size' };
    }
    
    // Check file type - Still shows error immediately
    const validTypes = ['image/jpeg', 'image/jpg'];
    const fileType = file.type.toLowerCase();
    if (!validTypes.some(type => fileType.includes(type.replace('image/', '')))) {
        showError(`${file.name} is not a supported image type`);
        return { isValid: false, reason: 'type' };
    }
    
    // Check for duplicates - Returns reason without showing error
    const isDuplicate = selectedFiles.some(f => 
        f.name === file.name && f.size === file.size
    );
    
    if (isDuplicate) {
        return { isValid: false, reason: 'duplicate' };
    }
    
    return { isValid: true };
}

// ============ UPDATE FILE PREVIEWS ============
function updateFilePreviews() {
    const previewGrid = document.getElementById('previewGrid');
    if (!previewGrid) return;
    
    previewGrid.innerHTML = '';
    
    if (selectedFiles.length === 0) {
        previewGrid.innerHTML = `
            <div class="empty-preview">
                <div class="empty-preview-icon">📁</div>
                <p>No files selected</p>
                <p class="empty-preview-hint">Click the upload area to add files</p>
            </div>
        `;
        return;
    }
    
    selectedFiles.forEach((file, index) => {
        const card = createFileCard(file, index);
        previewGrid.appendChild(card);
    });
}

// ============ CREATE FILE CARD ============
// ============ CREATE FILE CARD ============
function createFileCard(file, index) {
    const card = document.createElement('div');
    card.className = 'preview-card';
    card.dataset.index = index; 
    
    // Get status from the results array
    const result = conversionResults[index];
    const isDone = result && result.status === 'success';
    const isProcessing = result && result.status === 'processing';

    // Apply CSS Classes for your black/orange/green styling
    if (isDone) card.classList.add('completed');
    if (isProcessing) card.classList.add('processing');

    // ONE ICON FOR EVERYTHING - Simple, clean, works for all
    const iconEmoji = '🖼️';

    card.innerHTML = `
        <button class="remove-file" title="Remove file">×</button>
        <div class="thumbnail-container">
            <div class="file-icon">${iconEmoji}</div>
            <img src="" alt="${file.name}" class="preview-image" style="display: none;">
            <div class="thumb-loader" style="display: none;">Loading...</div>
        </div>
        <div class="preview-info">
            <div class="file-name" title="${file.name}">${shortenFileName(file.name)}</div>
            <div class="file-size">${formatSize(file.size)}</div>
            <button class="convert-single-btn">
                ${isDone ? 'Download' : isProcessing ? 'Processing...' : 'Convert'}
            </button>
        </div>
    `;

    const imgElement = card.querySelector('.preview-image');
    const loader = card.querySelector('.thumb-loader');
    const iconElement = card.querySelector('.file-icon');

    // When image loads, hide icon and show image
    imgElement.onload = () => {
        iconElement.style.display = 'none';
        imgElement.style.display = 'block';
        loader.style.display = 'none';
    };

    // Generate preview in background
    generatePreviewThumbnail(file, imgElement, loader, iconElement);

    // Remove Logic
    card.querySelector('.remove-file').addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        const idx = parseInt(card.dataset.index);
        removeFile(idx);
    });
    
    // Convert/Download Logic
    card.querySelector('.convert-single-btn').addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        const idx = parseInt(card.dataset.index);
        
        const currentRes = conversionResults[idx];
        
        if (currentRes && currentRes.status === 'success') {
            downloadConvertedFile(idx);
        } else if (!isConverting && (!currentRes || currentRes.status !== 'processing')) {
            convertSingleFileStandalone(idx);
        }
    });
    
    return card;
}

async function generatePreviewThumbnail(file, imgElement, loaderElement) {
    try {
        // If the image is MASSIVE, we tell the browser to only decode 
        // a small portion of it into memory. This is the ultimate lag-fix.
        const bitmap = await createImageBitmap(file, { 
            resizeWidth: 300, 
            resizeQuality: 'low' 
        });

        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(bitmap, 0, 0);

        imgElement.src = canvas.toDataURL('image/jpeg', 0.6); // Lower quality for preview
        imgElement.style.display = 'block';
        if (loaderElement) loaderElement.style.display = 'none';

        bitmap.close();
    } catch (err) {
        // Fallback for images that are TOO big for the browser's canvas limit
        loaderElement.textContent = "Preview unavailable (Image too large)";
    }
}

// ============ GET TOTAL PIXELS IN IMAGE ============
async function getImagePixels(file) {
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
            const pixels = img.width * img.height;
            URL.revokeObjectURL(img.src);
            resolve(pixels);
        };
        img.onerror = () => resolve(0);
        img.src = URL.createObjectURL(file);
    });
}

// ============ UPDATE FILE CARD STATUS ============
function updateFileCardStatus(index, status) {
    const previewGrid = document.getElementById('previewGrid');
    if (!previewGrid) return;
    
    // 1. Get the actual file object from our array using the index
    const file = selectedFiles[index];
    if (!file) return;

    // 2. THE FIX: Instead of looking for [data-index], find the card 
    // where the .file-name element's title matches our file.name
    const cards = Array.from(previewGrid.querySelectorAll('.preview-card'));
    const card = cards.find(c => {
        const nameEl = c.querySelector('.file-name');
        return nameEl && nameEl.title === file.name;
    });

    // If card isn't found (maybe it was deleted), just exit
    if (!card) return;
    
    // 3. Keep the data-index attribute in sync just in case
    card.dataset.index = index;

    // 4. Update the classes and button as usual
    card.classList.remove('processing', 'completed', 'failed');
    if (status !== 'pending') card.classList.add(status);
    
    const btn = card.querySelector('.convert-single-btn');
    if (btn) {
        switch(status) {
            case 'processing':
                btn.textContent = 'Processing...';
                btn.disabled = true;
                break;
            case 'completed':
                btn.textContent = 'Download';
                btn.disabled = false;
                break;
            case 'failed':
                btn.textContent = 'Failed';
                btn.disabled = true;
                break;
            default:
                btn.textContent = 'Convert';
                btn.disabled = false;
        }
    }
}

// Helper to get image dimensions without full decode
async function getImageDimensions(file) {
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
            const dims = { w: img.width, h: img.height };
            URL.revokeObjectURL(img.src);
            resolve(dims);
        };
        img.onerror = () => resolve({ w: 0, h: 0 });
        img.src = URL.createObjectURL(file);
    });
}

async function getConcurrencyForFile(file) {
    const dims = await getImageDimensions(file);
    const isLarge = dims.w > 3000 || dims.h > 3000;
    const cpuCores = navigator.hardwareConcurrency || 4;
    
    // Safety for your i3: Leave 1 core for the UI
    const maxSafeCores = Math.max(1, cpuCores - 1);

    if (window.qualityMode === 'best') {
        return isLarge ? 2 : maxSafeCores; 
    } else {
        // Optimized mode is RAM heavy
        return isLarge ? 1 : maxSafeCores;
    }
}

// ============ MAIN CONVERSION FUNCTIONS ============
// ============ UPDATE startBatchConversion() ============
async function startBatchConversion() {
    if (selectedFiles.length === 0 || isConverting) {
        if (selectedFiles.length === 0) showError('Please select files first');
        return;
    }

    const filesToConvert = selectedFiles.map((_, i) => i).filter(i => 
        !conversionResults[i] || conversionResults[i].status !== 'success'
    );

    if (filesToConvert.length === 0) {
        showMessage('All files are already converted! ✨');
        return;
    }

    isConverting = true;
    showProgressModal();
    const convertBtn = document.getElementById('convertBtn');
    if (convertBtn) { convertBtn.disabled = true; convertBtn.textContent = 'Processing...'; }

    // 1. ANALYZE PHASE - Calculate TOTAL PIXELS
    conversionQueue = [];
    activeWorkers.clear();
    totalPixels = 0;
    processedPixels = 0;
    pixelProgress.clear();
    
    showMessage('Analyzing image sizes...');
    
    for (const index of filesToConvert) {
        const file = selectedFiles[index];
        const concurrency = await getConcurrencyForFile(file);
        const pixels = await getImagePixels(file);
        
        totalPixels += pixels;
        pixelProgress.set(file.name, { pixels, processed: 0 });
        
        conversionQueue.push({ index, file, concurrency, status: 'waiting' });
    }

    // Sort: Smallest concurrency first (the most restrictive files)
    conversionQueue.sort((a, b) => a.concurrency - b.concurrency);

    // Update progress display with pixel info
    updatePixelProgress();

    // 2. PROCESS PHASE (The Orchestrator)
    while (isConverting) {
        const allDone = conversionQueue.every(item => item.status === 'done');
        if (allDone) break;

        // Find files that can run right now
        for (let item of conversionQueue) {
            if (item.status === 'waiting' && activeWorkers.size < item.concurrency) {
                item.status = 'processing';
                activeWorkers.add(item.index);

                // Self-executing process lane
                (async (task) => {
                    try {
                        await convertSingleFile(task.index);
                    } catch (e) {
                        console.error("Task failed", e);
                    } finally {
                        task.status = 'done';
                        activeWorkers.delete(task.index);
                    }
                })(item);
            }
        }

        // Wait a tiny bit before checking the queue again
        await new Promise(r => setTimeout(r, 100));
        
        // Safety break
        if (activeWorkers.size === 0 && conversionQueue.every(i => i.status !== 'waiting')) {
            const stillProcessing = conversionQueue.some(i => i.status === 'processing');
            if (!stillProcessing) break;
        }
    }

    // 3. FINALIZE
    if (isConverting) {
        const downloadAllBtn = document.querySelector(".btn-download");
        if (downloadAllBtn) {
            downloadAllBtn.style.display = "block";
        }
        finalizeConversion();
    }
}

// ============ UPDATE convertSingleFile (add at top) ============
// ============ UPDATE convertSingleFile() ============
async function convertSingleFile(index) {
    const file = selectedFiles[index];
    if (!file) return;
    
    if (conversionResults[index]?.status === 'processing') {
        console.log('File already processing');
        return;
    }
    
    const originalFileName = file.name;
    updateFileCardStatus(index, 'processing');
    
    try {
        const pngBlob = await convertJpgToPngSimple(file, originalFileName);
        
        const currentIndex = selectedFiles.findIndex(f => f.name === originalFileName);
        if (currentIndex === -1) return;
        
        conversionResults[currentIndex] = {
            blob: pngBlob,
            fileName: originalFileName.replace(/\.[^/.]+$/, "") + '.png',
            status: 'success'
        };
        
        // Mark pixels as processed
        const pixelData = pixelProgress.get(originalFileName);
        if (pixelData) {
            pixelData.processed = pixelData.pixels;
            processedPixels += pixelData.pixels;
        }
        
        updateFileCardStatus(currentIndex, 'completed');
        updatePixelProgress(); // Use pixel-based update
        
    } catch (error) {
        console.error('Conversion failed:', error);
        const currentIndex = selectedFiles.findIndex(f => f.name === originalFileName);
        if (currentIndex !== -1) {
            conversionResults[currentIndex] = { status: 'failed' };
            updateFileCardStatus(currentIndex, 'failed');
            
            // Mark failed pixels as processed too (for progress)
            const pixelData = pixelProgress.get(originalFileName);
            if (pixelData) {
                pixelData.processed = pixelData.pixels;
                processedPixels += pixelData.pixels;
            }
        }
        updatePixelProgress();
    }
}

// ============ UPDATE THIS FUNCTION ============
function updatePixelProgress() {
    if (totalPixels === 0) return;
    
    const percent = Math.round((processedPixels / totalPixels) * 100);
    const processed = Object.values(conversionResults).filter(r => r.status === 'success').length;
    const failed = Object.values(conversionResults).filter(r => r.status === 'failed').length;
    const total = selectedFiles.length;
    
    // Format pixels as WHOLE NUMBERS
    const formatPixels = (pixels) => {
        if (pixels > 1000000) return Math.round(pixels / 1000000) + ' million';
        if (pixels > 1000) return Math.round(pixels / 1000) + ' thousand';
        return pixels.toString();
    };
    
    // Update progress bar
    const progressBar = document.getElementById('progressBar');
    if (progressBar) {
        progressBar.style.width = `${percent}%`;
        progressBar.setAttribute('aria-valuenow', percent);
    }
    
    // Update text with CLEAN whole numbers
    const progressText = document.getElementById('progressText');
    if (progressText) {
        progressText.textContent = `Processing ${formatPixels(processedPixels)} of ${formatPixels(totalPixels)} pixels`;
    }
    
    const progressPercent = document.getElementById('progressPercent');
    if (progressPercent) {
        progressPercent.textContent = `${percent}%`;
    }
    
    // Update counts
    const completedCount = document.getElementById('completedCount');
    if (completedCount) completedCount.textContent = processed;
    
    const failedCount = document.getElementById('failedCount');
    if (failedCount) failedCount.textContent = failed;
    
    const remainingCount = document.getElementById('remainingCount');
    if (remainingCount) remainingCount.textContent = total - (processed + failed);
}



// 1. Keep your worker pool variable global but empty at first
// ==========================================
// 1. ENGINE STATE & WORKER SETUP
// ==========================================
let jpgPngWorkers = [];
let jpgWorkerIndex = 0;
window.qualityMode = 'best'; // Global source of truth

// ============ UPDATED ENGINE WITH TRANSFERABLES ============
async function initConverter() {
    try {
        const [upngRes, pakoRes] = await Promise.all([
            fetch('upng.js'),
            fetch('pako.js')
        ]);
        const upngCode = await upngRes.text();
        const pakoCode = await pakoRes.text();

        // Standard worker pool count
        const numWorkers = Math.max(1, (navigator.hardwareConcurrency || 4) - 1);
        
        for (let i = 0; i < numWorkers; i++) {
            const workerCode = `
                const window = self;
                const global = self;
                ${pakoCode}
                ${upngCode}
                
                self.onmessage = async (e) => {
                    let bitmap = null;
                    let canvas = null;
                    let ctx = null;

                    try {
                        const { blob, mode, originalName } = e.data;
                        
                        // 1. Create and draw
                        bitmap = await createImageBitmap(blob);
                        canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
                        ctx = canvas.getContext("2d");
                        ctx.drawImage(bitmap, 0, 0);
                        
                        // 🔥 MEMORY FIX 1: Close bitmap IMMEDIATELY after drawing
                        bitmap.close(); 
                        bitmap = null; 
                        
                        let finalBuffer;
                        if (mode === 'optimized') {
                            // UPNG Mode: Uses raw pixel data
                            let imgDataObj = ctx.getImageData(0, 0, canvas.width, canvas.height);
                            let rawPixels = imgDataObj.data.buffer;
                            
                            finalBuffer = UPNG.encode([rawPixels], canvas.width, canvas.height, 256);
                            
                            // 🔥 MEMORY FIX 2: Explicitly clear raw data references
                            imgDataObj = null;
                            rawPixels = null;
                        } else {
                            // Standard Mode: Native browser compression
                            const blobPng = await canvas.convertToBlob({ type: "image/png" });
                            finalBuffer = await blobPng.arrayBuffer();
                        }

                        // 🔥 MEMORY FIX 3: Reset Canvas to 1x1 to release GPU backing store
                        ctx.clearRect(0, 0, canvas.width, canvas.height);
                        canvas.width = 1; 
                        canvas.height = 1;

                        // 2. Transfer the buffer (Zero-copy)
                        self.postMessage({ 
                            buffer: finalBuffer, 
                            type: 'image/png', 
                            originalName: originalName 
                        }, [finalBuffer]);

                        // 🔥 MEMORY FIX 4: Nullify the final reference
                        finalBuffer = null;

                    } catch (err) {
                        if (bitmap) bitmap.close();
                        self.postMessage({ error: err.message, originalName: e.data.originalName });
                    }
                };
            `;
            const blob = new Blob([workerCode], { type: "application/javascript" });
            const workerUrl = URL.createObjectURL(blob);
            const worker = new Worker(workerUrl);
            
            jpgPngWorkers.push(worker);
            
            // Clean up the URL object to avoid a small memory leak in the main thread
            URL.revokeObjectURL(workerUrl);
        }
        console.log("Converter Engine Ready (Extreme Memory Hygiene Enabled).");
    } catch (err) {
        console.error("Failed to start converter:", err);
    }
}
initConverter();

// ==========================================
// 2. UI SELECTORS & SWITCH LOGIC
// ==========================================
const cp_btnBest = document.getElementById('optionBest');
const cp_btnOptimized = document.getElementById('optionOptimized');
const cp_slider = document.getElementById('qualitySlider');
const cp_labelCurrent = document.getElementById('currentSetting');
const cp_labelSize = document.getElementById('fileSizeEstimate');
const cp_labelComp = document.getElementById('compressionLevel');
const cp_labelUse = document.getElementById('bestForUse');

function cp_updateUI(mode) {
    window.qualityMode = mode; 

    if (mode === 'best') {
        cp_slider.style.transform = 'translateX(0%)';
        cp_btnBest.classList.add('active');
        cp_btnBest.classList.remove('inactive');
        cp_btnOptimized.classList.add('inactive');
        cp_btnOptimized.classList.remove('active');

        cp_labelCurrent.textContent = 'Best Quality (100%)';
        cp_labelCurrent.className = 'quality-value best';
        cp_labelSize.textContent = '~150-400% of original'; 
        cp_labelComp.textContent = 'Lossless (Native)';
        cp_labelUse.textContent = 'Print, Archiving, Professional Use';
    } else {
        cp_slider.style.transform = 'translateX(100%)';
        cp_btnOptimized.classList.add('active');
        cp_btnOptimized.classList.remove('inactive');
        cp_btnBest.classList.add('inactive');
        cp_btnBest.classList.remove('active');

        cp_labelCurrent.textContent = 'Optimized Size (256 Colors)';
        cp_labelCurrent.className = 'quality-value good';
        cp_labelSize.textContent = '~40-70% of original'; 
        cp_labelComp.textContent = 'Intelligent Quantization';
        cp_labelUse.textContent = 'Web, Email, Storage Saving';
    }
}

// Event Listeners
cp_btnBest.addEventListener('click', () => {
    cp_updateUI('best');
    if (typeof showAlert === "function") showAlert('🎯 Best quality mode selected', 'success');
});

cp_btnOptimized.addEventListener('click', () => {
    cp_updateUI('optimized');
    if (typeof showAlert === "function") showAlert('⚡ Optimized size mode selected', 'success');
});

// Initialize UI
cp_updateUI('best');

// ==========================================
// 3. THE FINAL CONVERSION CALL
// ==========================================
function convertJpgToPngSimple(jpgBlob, fileName) {
    return new Promise((resolve, reject) => {
        if (jpgPngWorkers.length === 0) return reject("Engine loading...");

        const worker = jpgPngWorkers[jpgWorkerIndex];
        jpgWorkerIndex = (jpgWorkerIndex + 1) % jpgPngWorkers.length;

        // Create a specific function to handle THIS file only
        const handleMessage = (e) => {
            if (e.data.originalName === fileName) {
                worker.removeEventListener('message', handleMessage);
                clearTimeout(timeout);
                
                if (e.data?.error) reject(e.data.error);
                else {
                    const blob = new Blob([e.data.buffer], { type: e.data.type });
                    resolve(blob);
                }
            }
        };

        const timeout = setTimeout(() => {
            worker.removeEventListener('message', handleMessage);
            reject("Timeout: Image too large or worker busy");
        }, 120000);

        worker.addEventListener('message', handleMessage);

        worker.postMessage({ 
            blob: jpgBlob, 
            mode: window.qualityMode,
            originalName: fileName 
        });
    });
}




// ============ CONVERT SINGLE FILE (STANDALONE) ============
// ============ REPLACE THIS ENTIRE FUNCTION ============
// ============ REPLACE convertSingleFileStandalone() ============
async function convertSingleFileStandalone(index) {
    const file = selectedFiles[index];
    if (!file) return;
    
    if (conversionResults[index] && conversionResults[index].status === 'success') {
        downloadConvertedFile(index);
        return;
    }
    
    const originalName = file.name;
    
    if (isConverting) {
        const concurrency = await getConcurrencyForFile(file);
        conversionQueue.push({ 
            index, 
            file, 
            concurrency, 
            status: 'waiting',
            source: 'single'
        });
        conversionQueue.sort((a, b) => a.concurrency - b.concurrency);
        updateFileCardStatus(index, 'pending');
        return;
    }
    
    if (isSingleConverting) {
        const concurrency = await getConcurrencyForFile(file);
        singleConversionQueue.push({ 
            index, 
            file, 
            concurrency, 
            originalName,
            status: 'waiting' 
        });
        
        updateFileCardStatus(index, 'pending');
        
        // 🔥 CRITICAL: Trigger queue to check for new files!
        // The queue might be idle or waiting, so wake it up
        if (!isSingleConverting) {
            isSingleConverting = true;
        }
        processSingleQueue(); // Call this to wake up the queue!
        
        return;
    }
    
    isSingleConverting = true;
    singleConversionQueue = [];
    
    const concurrency = await getConcurrencyForFile(file);
    singleConversionQueue.push({ 
        index, 
        file, 
        concurrency, 
        originalName,
        status: 'waiting' 
    });
    
    processSingleQueue();
}

// ============ REPLACE processSingleQueue() ============
let activeSingleWorkers = new Set();

async function processSingleQueue() {
    if (!isSingleConverting || singleConversionQueue.length === 0) {
        isSingleConverting = false;
        return;
    }

    // CONTINUOUSLY check for files to process
    const checkQueue = () => {
        if (!isSingleConverting) return;
        
        let started = false;
        
        for (let item of singleConversionQueue) {
            if (item.status === 'waiting' && activeSingleWorkers.size < item.concurrency) {
                item.status = 'processing';
                activeSingleWorkers.add(item.index);
                started = true;
                
                updateFileCardStatus(item.index, 'processing');
                
                // Process this file
                (async (task) => {
                    try {
                        await convertSingleFile(task.index);
                        updatePixelProgress();
                        
                        const queueIndex = singleConversionQueue.findIndex(q => q.index === task.index);
                        if (queueIndex !== -1) {
                            singleConversionQueue.splice(queueIndex, 1);
                        }
                    } catch (error) {
                        console.error('Single conversion failed:', error);
                        updateFileCardStatus(task.index, 'failed');
                        updatePixelProgress();
                        
                        const queueIndex = singleConversionQueue.findIndex(q => q.index === task.index);
                        if (queueIndex !== -1) {
                            singleConversionQueue.splice(queueIndex, 1);
                        }
                    } finally {
                        activeSingleWorkers.delete(task.index);
                        
                        // Check if all done
                        if (singleConversionQueue.length === 0) {
                            isSingleConverting = false;
                        } else {
                            // Check queue again
                            checkQueue();
                        }
                    }
                })(item);
                
                break; // Start one file, then loop will continue
            }
        }
        
        // If nothing started but queue has waiting items, check again
        if (!started && singleConversionQueue.length > 0) {
            setTimeout(checkQueue, 200);
        }
    };
    
    // Start checking
    checkQueue();
}

// ============ DOWNLOAD FUNCTIONS ============
function downloadConvertedFile(index) {
    // FIX: Get the actual card to find the file name
    const card = document.querySelector(`.preview-card[data-index="${index}"]`);
    if (!card) return;

    const fileNameEl = card.querySelector('.file-name');
    const originalFileName = fileNameEl ? fileNameEl.title : '';
    
    if (!originalFileName) return;
    
    // FIX: Find the result by matching file name instead of index
    const fileNameWithoutExt = originalFileName.replace(/\.[^/.]+$/, "");
    const expectedPngName = fileNameWithoutExt + '.png';
    
    // Find the result that matches this file
    const resultEntry = Object.entries(conversionResults).find(([_, result]) => 
        result && result.fileName === expectedPngName
    );
    
    if (!resultEntry) {
        showError('File not available for download');
        return;
    }
    
    const result = resultEntry[1];
    
    // Rest of your download code...
    const btn = card.querySelector('.convert-single-btn');
    if (btn) {
        btn.textContent = 'Downloading...';
        btn.style.opacity = '0.7';
        btn.style.pointerEvents = 'none';
    }
    
    const link = document.createElement('a');
    link.href = URL.createObjectURL(result.blob);
    link.download = result.fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    setTimeout(() => {
        URL.revokeObjectURL(link.href);
        if (btn) {
            btn.textContent = 'Download';
            btn.style.opacity = '1';
            btn.style.pointerEvents = 'auto';
        }
    }, 1500);
}
var downloadAllBtn=document.querySelector(".btn-download");
downloadAllBtn.addEventListener("click",downloadAllConverted);

function downloadAllConverted() {
    let downloaded = 0;
    const delay = 300; // ms between downloads
    
    // FIX: Iterate through all results and match them to current files
    selectedFiles.forEach((file, index) => {
        const fileNameWithoutExt = file.name.replace(/\.[^/.]+$/, "");
        const expectedPngName = fileNameWithoutExt + '.png';
        
        // Find result for this file
        const resultEntry = Object.entries(conversionResults).find(([_, result]) => 
            result && result.fileName === expectedPngName && result.status === 'success'
        );
        
        if (resultEntry) {
            setTimeout(() => {
                // Use the current index to trigger download
                downloadConvertedFile(index);
            }, downloaded * delay);
            downloaded++;
        }
    });
    
    if (downloaded > 0) {
        showMessage(`Downloading ${downloaded} file${downloaded > 1 ? 's' : ''}...`);
    } else {
        showError('No converted files available for download');
    }
}

// ============ PROGRESS MANAGEMENT ============
function showProgressModal() {
    const progressModal = document.getElementById('progressModal');
    if (progressModal) {
        progressModal.style.display = 'flex';
        
        // Reset progress
        const progressBar = document.getElementById('progressBar');
        if (progressBar) progressBar.style.width = '0%';
        
        const progressText = document.getElementById('progressText');
        if (progressText) progressText.textContent = `Processing 0 of ${selectedFiles.length}`;
        
        const progressPercent = document.getElementById('progressPercent');
        if (progressPercent) progressPercent.textContent = '0%';
        
        const completedCount = document.getElementById('completedCount');
        if (completedCount) completedCount.textContent = '0';
        
        const failedCount = document.getElementById('failedCount');
        if (failedCount) failedCount.textContent = '0';
        
        const remainingCount = document.getElementById('remainingCount');
        if (remainingCount) remainingCount.textContent = selectedFiles.length.toString();
        
        // Show cancel button, hide download button
        const cancelBtn = document.getElementById('cancelBtn');
        if (cancelBtn) cancelBtn.style.display = 'block';
        
        const downloadAllBtn = document.getElementById('downloadAllBtn');
        if (downloadAllBtn) downloadAllBtn.style.display = 'none';
    }
}

function hideProgressModal() {
    const progressModal = document.getElementById('progressModal');
    if (progressModal) {
        progressModal.style.display = 'none';
    }
}

function updateProgress() {
    const total = selectedFiles.length;
    const completed = Object.values(conversionResults).filter(r => r.status === 'success').length;
    const failed = Object.values(conversionResults).filter(r => r.status === 'failed').length;
    const processed = completed + failed;
    const percent = Math.round((processed / total) * 100);
    
    // Update progress bar
    const progressBar = document.getElementById('progressBar');
    if (progressBar) {
        progressBar.style.width = `${percent}%`;
        progressBar.setAttribute('aria-valuenow', percent);
    }
    
    // Update text
    const progressText = document.getElementById('progressText');
    if (progressText) {
        progressText.textContent = `Processing ${processed} of ${total}`;
    }
    
    const progressPercent = document.getElementById('progressPercent');
    if (progressPercent) {
        progressPercent.textContent = `${percent}%`;
    }
    
    // Update counts
    const completedCount = document.getElementById('completedCount');
    if (completedCount) completedCount.textContent = completed;
    
    const failedCount = document.getElementById('failedCount');
    if (failedCount) failedCount.textContent = failed;
    
    const remainingCount = document.getElementById('remainingCount');
    if (remainingCount) remainingCount.textContent = total - processed;
}

var cancelAllBtn=document.querySelector(".btn-cancel");
cancelAllBtn.addEventListener("click",cancelAllConversions);

// ============ REPLACE cancelAllConversions with THIS ============
function cancelAllConversions() {
    isConverting = false; 
    isSingleConverting = false;
    conversionQueue = [];
    singleConversionQueue = [];
    activeWorkers.clear();
    if (typeof activeSingleWorkers !== 'undefined') activeSingleWorkers.clear();
    
    // 🔥 KILL ALL WORKERS - Free the CPU/RAM!
    if (typeof jpgPngWorkers !== 'undefined') {
        jpgPngWorkers.forEach(worker => {
            try { worker.terminate(); } catch (e) { console.log("Worker terminate error:", e); }
        });
        jpgPngWorkers = [];
    }
    
    // Restart fresh workers
    initConverter();
    
    hideProgressModal();
    
    // Reset Main Button
    const convertBtn = document.getElementById('convertBtn');
    if (convertBtn) {
        convertBtn.disabled = false;
        convertBtn.textContent = 'Convert All';
        convertBtn.classList.remove('processing');
    }

    // Reset UI cards but KEEP existing success results
    selectedFiles.forEach((_, index) => {
        const result = conversionResults[index];
        // If it wasn't finished, set it back to 'pending'
        if (!result || result.status !== 'success') {
            updateFileCardStatus(index, 'pending');
        }
    });
    
    showMessage('Process stopped - Engine reset');
}

function finalizeConversion() {
    // Only hide modal if we actually finished or stopped
    hideProgressModal();
    isConverting = false;

    const convertBtn = document.getElementById('convertBtn');
    if (convertBtn) {
        convertBtn.disabled = false;
        convertBtn.textContent = 'Convert All';
    }

    // Show "Download All" only if there is at least one success
    const hasSuccess = Object.values(conversionResults).some(r => r.status === 'success');
    const downloadAllBtn = document.getElementById('downloadAllBtn'); // Main UI one
    if (downloadAllBtn) {
        downloadAllBtn.style.display = hasSuccess ? 'block' : 'none';
    }
}

// ============ FILE MANAGEMENT ============
function removeFile(index) {
    const targetIndex = parseInt(index);
    
    // 1. Remove from data array
    selectedFiles.splice(targetIndex, 1);
    
    // 2. RE-INDEX the results object (Keep your original logic here)
    const newResults = {};
    for (let i = 0; i < selectedFiles.length; i++) {
        let oldIndex = (i >= targetIndex) ? i + 1 : i;
        if (conversionResults[oldIndex]) {
            newResults[i] = conversionResults[oldIndex];
        }
    }
    conversionResults = newResults;

    // 3. UI SYNC: Remove the specific card and update IDs of the rest
    const previewGrid = document.getElementById('previewGrid');
    const cardToRemove = previewGrid.querySelector(`.preview-card[data-index="${targetIndex}"]`);
    
    if (cardToRemove) {
        cardToRemove.remove(); // Visual removal
        // ============ ADD THIS INSIDE removeFile() ============
// After finding targetIndex, add these lines:

// Remove from single queue if present
const singleIndex = singleConversionQueue.findIndex(q => q.index === targetIndex);
if (singleIndex !== -1) singleConversionQueue.splice(singleIndex, 1);

// Remove from batch queue if present
const batchIndex = conversionQueue.findIndex(q => q.index === targetIndex);
if (batchIndex !== -1) conversionQueue.splice(batchIndex, 1);
        
        // Update all following cards so their buttons work with the new array order
        const remainingCards = previewGrid.querySelectorAll('.preview-card');
        remainingCards.forEach((card, i) => {
            card.dataset.index = i; // This updates what the buttons see when clicked
        });
    }

    // 4. Update Global UI Elements
    updateFileCount();      
    updateDropzoneText();   
    
    if (selectedFiles.length === 0) {
        hidePreviewSection();
        updateFilePreviews(); // Show empty state
    }
    
    const convertBtn = document.getElementById('convertBtn');
    if (convertBtn) {
        convertBtn.textContent = `Convert All`;
    }
}

function clearAllFiles() {
    if (selectedFiles.length === 0) return;
    
    selectedFiles = [];
    conversionResults = {};
    updateFilePreviews();
    hidePreviewSection();
    updateDropzoneText();
    showMessage('All files cleared');
}

// ============ UI UPDATE FUNCTIONS ============
function updateFileCount() {
    const fileCount = document.getElementById('fileCount');
    if (fileCount) {
        fileCount.textContent = `(${selectedFiles.length}/${maxFiles})`;
    }
}

function showPreviewSection() {
    const previewSection = document.getElementById('previewSection');
    if (previewSection) {
        previewSection.style.display = 'block';
        previewSection.classList.add('visible');
        setTimeout(() => {
            previewSection.scrollIntoView({ 
                behavior: 'smooth', 
                block: 'start' 
            });
        }, 50); // Small delay to ensure the display: block is processed
    }
}

function hidePreviewSection() {
    const previewSection = document.getElementById('previewSection');
    if (previewSection) {
        previewSection.style.display = 'none';
        previewSection.classList.remove('visible');
    }
}

function updateDropzoneText() {
    const dropzone = document.getElementById('dropzone');
    if (!dropzone) return;
    
    const dropzoneText = dropzone.querySelector('.dropzone-text');
    if (dropzoneText) {
        if (selectedFiles.length > 0) {
            dropzoneText.textContent = `${selectedFiles.length} file${selectedFiles.length > 1 ? 's' : ''} selected`;
            dropzoneText.classList.add('has-files');
        } else {
            dropzoneText.textContent = 'Click or drag image to convert';
            dropzoneText.classList.remove('has-files');
        }
    }
}

// ============ HELPER FUNCTIONS ============
function shortenFileName(name, maxLength = 20) {
    if (name.length <= maxLength) return name;
    return name.substring(0, maxLength - 3) + '...';
}

function formatSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return (bytes / Math.pow(1024, i)).toFixed(1) + ' ' + sizes[i];
}

// ============ MESSAGE/ERROR FUNCTIONS ============
function showMessage(text) {
    createAlert(text, 'success');
}

function showError(text) {
    createAlert(text, 'error');
}

function createAlert(text, type) {
    // Create alert element
    const alert = document.createElement('div');
    alert.className = `alert alert-${type}`;
    
    // Set icon based on type
    let icon = 'ℹ️';
    if (type === 'error') icon = '⚠️';
    if (type === 'success') icon = '✅';
    
    alert.innerHTML = `
        <div class="alert-title">
            <span>${icon}</span>
            <span>${type === 'error' ? 'Error' : 'Success'}</span>
        </div>
        <div class="alert-message">${text}</div>
    `;
    
    // Add to container or create one
    let container = document.getElementById('alertContainer');
    if (!container) {
        container = document.createElement('div');
        container.id = 'alertContainer';
        container.className = 'alert-container';
        document.body.appendChild(container);
    }
    
    container.appendChild(alert);
    
    // Remove after 3 seconds
    setTimeout(function() {
        alert.classList.add('slide-out');
        setTimeout(function() {
            alert.remove();
        }, 300);
    }, 3000);
}


// Collapse/Expand Settings

const collapseBtn = document.getElementById('collapseBtn');
const qualityContainer = document.getElementById('qualityToggleContainer');

// Check if user previously opened settings
const wasExpanded = localStorage.getItem('settingsExpanded') === 'true';

// START HIDDEN - only expand if user previously opened
if (wasExpanded) {
    qualityContainer.classList.remove('collapsed');
    collapseBtn.classList.add('rotated');
} else {
    // Default: HIDDEN
    qualityContainer.classList.add('collapsed');
    collapseBtn.classList.remove('rotated');
}

collapseBtn.addEventListener('click', function() {
    const isCollapsed = qualityContainer.classList.contains('collapsed');
    
    if (isCollapsed) {
        // Expand settings
        qualityContainer.classList.remove('collapsed');
        collapseBtn.classList.add('rotated');
        localStorage.setItem('settingsExpanded', 'true');
    } else {
        // Collapse settings
        qualityContainer.classList.add('collapsed');
        collapseBtn.classList.remove('rotated');
        localStorage.setItem('settingsExpanded', 'false');
    }
});







