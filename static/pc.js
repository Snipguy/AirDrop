console.log("pc.js loaded");

if (typeof filesData !== 'undefined') {
    console.log("Files data received:", filesData);
}

let allFiles = [...filesData];     // full list from the server (source of truth)
let currentFiles = [...allFiles];  // filtered + sorted list being displayed
let sortBy = 'name'; // Default sort
let sortOrder = 'asc'; // Default order
let isSortMenuOpen = false;

// --- DOM Elements ---
const fileListContainer = document.getElementById('fileListContainer');
const searchInput = document.getElementById('searchInput');
const sortButton = document.getElementById('sortButton');
const sortMenu = document.getElementById('sortMenu');
const loadingOverlay = document.getElementById('loadingOverlay');
const ptrIndicator = document.getElementById('ptrIndicator');
const checkCircle = document.getElementById('indicator');


// --- Helper Functions ---
function formatBytes(bytes, decimals = 2) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

// *** getFileIcon FUNCTION ***
function getFileIcon(fileType, extension) {
    // Use fileType first, then fallback to extension for more specific icons
    switch(fileType) {
        case 'pdf': return '<i class="fas fa-file-pdf"></i>';
        case 'image': return '<i class="fas fa-image"></i>';
        case 'archive': return '<i class="fas fa-file-archive"></i>';
        case 'audio': return '<i class="fas fa-music"></i>';
        case 'video': return '<i class="fas fa-film"></i>';
        case 'document': return '<i class="fas fa-file-alt"></i>';
        case 'text': return '<i class="fas fa-file-text"></i>'; // Example for .txt
        default:
            if (extension === '.txt') return '<i class="fas fa-file-text"></i>';
            if (extension === '.js' || extension === '.html' || extension === '.css' || extension === '.py' || extension === '.go') return '<i class="fas fa-code"></i>';
            return '<i class="fas fa-file"></i>';
    }
}

function getSortDirectionIcon(type, order) {
    if (type === 'name') {
        return order === 'asc' ? '<i class="fas fa-sort-alpha-down"></i>' : '<i class="fas fa-sort-alpha-up"></i>';
    } else { // size, date
        return order === 'asc' ? '<i class="fas fa-sort-numeric-down"></i>' : '<i class="fas fa-sort-numeric-up"></i>';
    }
}

// --- Rendering Function ---
function renderFileList(filesToRender) {
    fileListContainer.innerHTML = ''; // Clear current list

    if (filesToRender.length === 0) {
        fileListContainer.innerHTML = '<p class="empty">No files found matching your search.</p>';
        return;
    }

    filesToRender.forEach(file => {
        const item = document.createElement('div');
        item.className = 'file-item';
        item.dataset.filename = file.name;
        item.dataset.type = file.type;

        const info = document.createElement('div');
        info.className = 'file-info';

        const icon = document.createElement('span');
        icon.className = 'file-icon';
        icon.innerHTML = getFileIcon(file.type, file.extension); // static markup only

        const details = document.createElement('div');
        details.className = 'file-details';

        const name = document.createElement('div');
        name.className = 'file-name';
        name.textContent = file.name;

        const meta = document.createElement('div');
        meta.className = 'file-meta';
        const size = document.createElement('span');
        size.className = 'size';
        size.textContent = formatBytes(file.size_bytes);
        const date = document.createElement('span');
        date.className = 'date';
        date.textContent = file.modified_date;
        meta.append(size, date);

        details.append(name, meta);
        info.append(icon, details);

        const link = document.createElement('a');
        link.className = 'download-btn';
        link.href = '/api/download/' + encodeURIComponent(file.name);
        link.setAttribute('download', file.name);
        link.innerHTML = '<i class="fa fa-download"></i>';

        item.append(info, link);
        fileListContainer.appendChild(item);
    });
}

// --- Sorting Function ---
function sortFiles(files, criteria, order) {
    const reverse = order === 'desc';
    let sorted = [...files]; // Work on a copy

    switch (criteria) {
        case 'size':
            sorted.sort((a, b) => (reverse ? b.size_bytes - a.size_bytes : a.size_bytes - b.size_bytes));
            break;
        case 'date':
            sorted.sort((a, b) => (reverse ? b.modified_timestamp - a.modified_timestamp : a.modified_timestamp - b.modified_timestamp));
            break;
        case 'name':
        default:
            sorted.sort((a, b) => {
                1
                const nameA = a.name.toLowerCase();
                const nameB = b.name.toLowerCase();
                if (nameA < nameB) return reverse ? 1 : -1;
                if (nameA > nameB) return reverse ? -1 : 1;
                return 0;
            });
            break;
    }
    return sorted;
}

// --- Filtering (Search) Function ---
function filterFiles(files, searchTerm) {
    if (!searchTerm) return files;
    const lowerSearch = searchTerm.toLowerCase();
    return files.filter(file => file.name.toLowerCase().includes(lowerSearch));
}

// --- Update Display ---
function updateDisplay() {
    const filtered = filterFiles(allFiles, searchInput.value.trim());
    currentFiles = sortFiles(filtered, sortBy, sortOrder);
    renderFileList(currentFiles);
}
console.log("1ST")
// --- Event Listeners ---

// Search Input
searchInput.addEventListener('input', () => {
    updateDisplay();
});

// Sort Button & Menu
sortButton.addEventListener('click', (e) => {
    e.stopPropagation(); // Prevent click from closing menu immediately
    isSortMenuOpen = !isSortMenuOpen;
    sortMenu.classList.toggle('show', isSortMenuOpen);
    if (isSortMenuOpen) {
        sortButton.querySelector('.fas').style.color = '#00bcd4'; // Highlight button
    }
});

// Close sort menu if clicking outside
document.addEventListener('click', (e) => {
    if (isSortMenuOpen && !sortMenu.contains(e.target) && !sortButton.contains(e.target)) {
        isSortMenuOpen = false;
        sortMenu.classList.remove('show');
        sortButton.querySelector('.fa-sort').style.color = '#fff';
    }
});

// Sort Menu Links
sortMenu.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', (e) => {
        e.preventDefault();
        const sortValue = link.dataset.sort;
        const [criteria, order] = sortValue.split('-');
        sortBy = criteria;
        sortOrder = order;

        // Update button text and icon
        sortButton.innerHTML = `<i class="${order === 'asc' ? 'fas fa-sort-numeric-down' : 'fas fa-sort-numeric-up'}"></i> ${criteria.charAt(0).toUpperCase() + criteria.slice(1)} (${order === 'asc' ? 'Asc' : 'Desc'})`;
        // If criteria is name, use alpha icons
        if (criteria === 'name') {
            sortButton.innerHTML = `<i class="${order === 'asc' ? 'fas fa-sort-alpha-down' : 'fas fa-sort-alpha-up'}"></i> ${criteria.charAt(0).toUpperCase() + criteria.slice(1)} (${order === 'asc' ? 'Asc' : 'Desc'})`;
        }
        sortButton.querySelector('i').style.color = '#00bcd4'; // Highlight active sort

        updateDisplay();
        isSortMenuOpen = false; // Close menu
        sortButton.querySelector('.fas').style.color = '#fff';
        sortMenu.classList.remove('show');
    });
});

// --- Initial Display & Setup ---
function initialize() {
    updateDisplay();
    loadingOverlay.style.opacity = '0';
    setTimeout(() => loadingOverlay.style.display = 'none', 500); // Fade out and hide
}

// --- Pull-to-Refresh Logic ---
let touchstartY = 0;
let touchmove = 0;
let isPulling = false;
const minPullDistance = 50; // Min distance to trigger refresh
const refreshIndicator = document.getElementById('ptrIndicator');

document.addEventListener('touchstart', (e) => {
    touchstartY = e.touches[0].clientY;
    isPulling = true;
    refreshIndicator.style.transition = 'none'; // Disable transition while tracking pull
}, { passive: true });

document.addEventListener('touchmove', (e) => {
    if (!isPulling) return;
    touchmove = e.touches[0].clientY - touchstartY;

    // Only act if pulling down from the top of the scrollable content
    if (touchmove > 0 && window.scrollY === 0) {
        e.preventDefault(); // Prevent background scrolling
        refreshIndicator.style.marginTop = `${Math.min(touchmove - 60, 100)}px`; // Adjust indicator position
        refreshIndicator.querySelector('i').style.transform = `rotate(${Math.min(touchmove / 2, 180)}deg)`;
        refreshIndicator.querySelector('i').className = touchmove > minPullDistance ? 'fas fa-chevron-up' : 'fas fa-chevron-down';
        refreshIndicator.querySelector('span').textContent = touchmove > minPullDistance ? 'Release to refresh' : 'Pull to refresh';

        if (touchmove > minPullDistance) {
            refreshIndicator.classList.add('pulling');
        } else {
            refreshIndicator.classList.remove('pulling');
        }
    } else {
            // If not at top or scrolling up, reset indicator visual
            refreshIndicator.style.marginTop = '-60px';
            refreshIndicator.querySelector('i').className = 'fas fa-chevron-down';
            refreshIndicator.querySelector('span').textContent = 'Pull to refresh';
            refreshIndicator.classList.remove('pulling');
    }
}, { passive: false }); // passive: false needed for preventDefault

document.addEventListener('touchend', () => {
    isPulling = false;
    refreshIndicator.style.transition = 'margin-top 0.3s ease-out'; // Re-enable transition

    if (touchmove > minPullDistance) {
        refreshIndicator.classList.add('refreshing');
        refreshIndicator.querySelector('i').className = 'fas fa-sync fa-spin';
        refreshIndicator.querySelector('span').textContent = 'Refreshing...';
        refreshIndicator.style.marginTop = '0px';

        // --- Refreshing ---
        setTimeout(() => {
            fetch('/api/files')
            .then(response => {
                if (!response.ok) {
                    throw new Error(`HTTP error! status: ${response.status}`);
                }
                console.log('/api/files has been set');
                return response.json()
            })
            .then(newFilesData => {
                allFiles = newFilesData;
updateDisplay();
    
                refreshIndicator.classList.remove('refreshing');
                refreshIndicator.classList.remove('pulling');
                refreshIndicator.querySelector('i').className = 'fas fa-check-circle'; // Success indicator
                refreshIndicator.querySelector('span').textContent = ' Refreshed!';
                checkCircle.style.transform = 'rotate(0deg)';
            })
            .catch(error => {
                console.error('Error fetching new files data:', error);
            });

            setTimeout(() => {
                refreshIndicator.style.marginTop = '-35px'; // Hide after a delay
            }, 1000);

        }, 1500); // Simulate network latency
    } else {
        // If not pulled enough, just reset
        refreshIndicator.style.marginTop = '-35px';
        refreshIndicator.querySelector('i').className = 'fas fa-chevron-down';
        refreshIndicator.querySelector('span').textContent = 'Pull to refresh';
    }
    touchmove = 0; // Reset pull distance
});
console.log("Hello Kitty")

// --- Initial Call ---
window.addEventListener('load', initialize);

// Function to show the preview modal and render content
function previewFile(event, fileInfo) {
    // Prevent default button action if it's a link or something that navigates
    if (event && typeof event.preventDefault === 'function') {
        event.preventDefault();
    }


    console.log("Previewing file:", fileInfo);

    const previewModal = document.getElementById('previewModal');
    const previewBody = document.getElementById('previewBody');

    if (!previewModal || !previewBody) {
        console.error("Preview modal or preview body element not found!");
        return;
    }

    let previewContent = '';
    const fileName = fileInfo.name;
    const fileType = fileInfo.type; // Assuming you have a 'type' field like 'image', 'pdf', 'document', etc.
    const fileUrl = `/api/files/${escapeHtml(fileName)}`; // Construct the URL to fetch the file content/path

    // --- Logic to determine preview content based on file type ---
    if (fileType.startsWith('image')) {
        // For images, use an img tag
        previewContent = `<img src="${fileUrl}" alt="${escapeHtml(fileName)}" style="max-width: 100%; max-height: 80vh; display: block; margin: auto;">`;
    } else if (fileType === 'pdf') {
        // For PDFs, embed using an iframe or object tag
        previewContent = `<iframe src="${fileUrl}" style="width:100%; height:80vh; border:none;"></iframe>`;
        // Or using an object tag:
        // previewContent = `<object data="${fileUrl}" type="application/pdf" width="100%" height="80vh">This browser does not support PDFs. Please download the file.</object>`;
    } else if (fileType.startsWith('text') || fileType === 'document' || fileType === 'plain') {
        fetch(fileUrl)
            .then(response => {
                if (!response.ok) {
                    throw new Error(`HTTP error! status: ${response.status}`);
                }
                return response.text();
            })
            .then(text => {
                // Use a preformatted block for text files to preserve formatting
                previewBody.innerHTML = `<pre style="white-space: pre-wrap; word-wrap: break-word; max-height: 80vh; overflow: auto;">${escapeHtml(text)}</pre>`;
                previewModal.style.display = 'flex'; // Make modal visible AFTER content is set
            })
            .catch(error => {
                console.error('Error fetching text file:', error);
                previewBody.innerHTML = `<p>Error loading preview for ${escapeHtml(fileName)}. <a href="${fileUrl}" download>Download file</a> instead.</p>`;
                previewModal.style.display = 'flex';
            });
        return; // Exit here as fetch is asynchronous
    } else if (fileType.startsWith('video')) {
         previewContent = `<video controls src="${fileUrl}" style="max-width: 100%; max-height: 80vh; display: block; margin: auto;"></video>`;
    } else if (fileType.startsWith('audio')) {
         previewContent = `<audio controls src="${fileUrl}" style="width: 100%; display: block; margin: auto;"></audio>`;
    }
    else {
        // For unsupported types or archives, provide a link to download
        previewContent = `<p>Preview not available for this file type (${fileType}).</p><a href="${fileUrl}" download style="display: block; margin-top: 15px;">Download ${fileName}</a>`;
    }

    // Set the content for non-async previews
    previewBody.innerHTML = previewContent;
    // Make the modal visible AFTER setting content
    previewModal.style.display = 'flex'; // Use 'flex' to center content if you're using flexbox for alignment
}

// Helper function to escape HTML characters for displaying text content safely
function escapeHtml(unsafe) {
    return unsafe
         .replace(/&/g, "&amp;")
         .replace(/</g, "&lt;")
         .replace(/>/g, "&gt;")
         .replace(/"/g, "&quot;")
         .replace(/'/g, "&#039;");
}

function closePreview() {
    const previewModal = document.getElementById('previewModal');
    const previewBody = document.getElementById('previewBody');
    if (previewModal) previewModal.style.display = 'none';
    if (previewBody) previewBody.innerHTML = ''; // Clear content
}

document.addEventListener('keydown', function(event) {
    const previewModal = document.getElementById('previewModal');
    if (previewModal && previewModal.style.display === 'flex' && event.key === 'Escape') {
        closePreview();
    }
});

document.addEventListener('DOMContentLoaded', (event) => {
    const previewModal = document.getElementById('previewModal');
    if (previewModal) previewModal.style.display = 'none'; // Ensure hidden on load
});

// Add an event listener for the Escape key to close the modal
document.addEventListener('keydown', function(event) {
    if (event.key === 'Escape') {
        closePreview();
    }
});


// function previewFile(filename) {
//     const previewModal = document.getElementById('previewModal');
//     const previewBody = document.getElementById('previewBody');

//     const fileExt = filename.split('.').pop().toLowerCase();

//     if (['png','jpg','jpeg','gif','webp'].includes(fileExt)) {
//         previewBody.innerHTML = `<img src="${filename}" style="max-width:100%; height:auto;" />`;
//     } else if (fileExt === 'txt') {
//         fetch(filename)
//             .then(res => res.text())
//             .then(text => {
//                 const escaped = text.replace(/</g, "&lt;").replace(/>/g, "&gt;");
//                 previewBody.innerHTML = `<pre style="white-space:pre-wrap;">${escaped}</pre>`;
//             })
//             .catch(err => {
//                 previewBody.innerHTML = `<p style="color:red;">Unable to load file: ${err}</p>`;
//             });
//     } else {
//         previewBody.innerHTML = `<p>This file type cannot be previewed.</p>`;
//     }

//     previewModal.style.display = 'flex';
// }

// function closePreview() {
//     document.getElementById('previewModal').style.display = 'none';
// }


// --- Placeholder for Multi-select (JS logic would go here) ---
// 1. Add a checkbox or tap-and-hold gesture to select files.
// 2. Show a "bar" at the bottom with "Download Selected", "Delete Selected" etc.
// 3. Modify the .file-item click listener to toggle selection mode.
// 4. Modify the download button logic to handle multiple files.
