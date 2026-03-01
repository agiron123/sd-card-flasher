// State
let currentMode = 'read'; // 'read' or 'write'
let selectedDrive = null;
let selectedImage = null;
let destinationPath = null;
let isRunning = false;

// DOM Elements
const modeReadBtn = document.getElementById('mode-read');
const modeWriteBtn = document.getElementById('mode-write');
const driveList = document.getElementById('drive-list');
const refreshBtn = document.getElementById('refresh-drives');
const destinationPathInput = document.getElementById('destination-path');
const browseDestinationBtn = document.getElementById('browse-destination');
const imageNameInput = document.getElementById('image-name');
const warningPanel = document.getElementById('warning-panel');
const progressPanel = document.getElementById('progress-panel');
const progressFill = document.getElementById('progress-fill');
const progressText = document.getElementById('progress-text');
const progressSpeed = document.getElementById('progress-speed');
const startBtn = document.getElementById('start-btn');
const statusSpan = document.getElementById('status');

// Initialize
async function init() {
  await loadDrives();
  updateUI();
}

// Mode switching
modeReadBtn.addEventListener('click', () => {
  currentMode = 'read';
  modeReadBtn.classList.add('active');
  modeWriteBtn.classList.remove('active');
  updateUI();
});

modeWriteBtn.addEventListener('click', () => {
  currentMode = 'write';
  modeWriteBtn.classList.add('active');
  modeReadBtn.classList.remove('active');
  updateUI();
});

// Load drives
async function loadDrives() {
  driveList.innerHTML = '<div class="loading">Detecting drives...</div>';
  
  try {
    const drives = await window.api.getDrives();
    
    if (drives.length === 0) {
      driveList.innerHTML = '<div class="loading">No external drives found. Insert an SD card.</div>';
      return;
    }
    
    driveList.innerHTML = '';
    
    drives.forEach(drive => {
      const item = document.createElement('div');
      item.className = 'drive-item';
      item.dataset.device = drive.device;
      
      item.innerHTML = `
        <div class="drive-info">
          <span class="drive-name">${drive.name || drive.device}</span>
          <span class="drive-details">${drive.device}</span>
        </div>
        <span class="drive-size">${formatSize(drive.size)}</span>
      `;
      
      item.addEventListener('click', () => selectDrive(drive, item));
      driveList.appendChild(item);
    });
    
    statusSpan.textContent = `Found ${drives.length} drive(s)`;
  } catch (error) {
    console.error('Error loading drives:', error);
    driveList.innerHTML = '<div class="loading">Error detecting drives</div>';
    statusSpan.textContent = 'Error detecting drives';
  }
}

// Refresh button
refreshBtn.addEventListener('click', loadDrives);

// Select drive
function selectDrive(drive, element) {
  // Deselect previous
  document.querySelectorAll('.drive-item').forEach(item => {
    item.classList.remove('selected');
  });
  
  selectedDrive = drive;
  element.classList.add('selected');
  
  updateUI();
}

// Browse destination
browseDestinationBtn.addEventListener('click', async () => {
  const path = await window.api.selectDestination();
  if (path) {
    destinationPath = path;
    destinationPathInput.value = path;
    updateUI();
  }
});

// Browse for image file (write mode)
async function selectImageFile() {
  const path = await window.api.selectImage();
  if (path) {
    selectedImage = path;
    updateUI();
  }
}

// Start operation
startBtn.addEventListener('click', async () => {
  if (isRunning) return;
  
  isRunning = true;
  startBtn.disabled = true;
  progressPanel.style.display = 'block';
  statusSpan.textContent = 'Operation in progress...';
  
  try {
    if (currentMode === 'read') {
      // Read SD card to image
      const imageName = imageNameInput.value || 'sd-card-backup';
      const fullPath = `${destinationPath}/${imageName}.img`;
      
      progressText.textContent = 'Reading SD card...';
      
      const result = await window.api.readDisk(selectedDrive.device, fullPath);
      
      if (result.success) {
        progressFill.style.width = '100%';
        progressText.textContent = 'Complete!';
        statusSpan.textContent = `Image saved to ${fullPath}`;
      } else {
        progressText.textContent = 'Error: ' + result.error;
        statusSpan.textContent = 'Operation failed';
      }
    } else {
      // Write image to SD card
      progressText.textContent = 'Writing to SD card...';
      
      const result = await window.api.writeDisk(selectedImage, selectedDrive.device);
      
      if (result.success) {
        progressFill.style.width = '100%';
        progressText.textContent = 'Complete!';
        statusSpan.textContent = 'Write complete!';
      } else {
        progressText.textContent = 'Error: ' + result.error;
        statusSpan.textContent = 'Operation failed';
      }
    }
  } catch (error) {
    progressText.textContent = 'Error: ' + error.message;
    statusSpan.textContent = 'Operation failed';
  }
  
  isRunning = false;
  startBtn.disabled = false;
});

// Listen for progress updates
window.api.onReadProgress((progress) => {
  // Parse dd progress output
  const match = progress.match(/(\d+)/);
  if (match) {
    progressText.textContent = `${match[1]} bytes transferred`;
  }
});

window.api.onWriteProgress((progress) => {
  const match = progress.match(/(\d+)/);
  if (match) {
    progressText.textContent = `${match[1]} bytes transferred`;
  }
});

// Update UI based on state
function updateUI() {
  const canStart = !isRunning && (
    (currentMode === 'read' && selectedDrive && destinationPath) ||
    (currentMode === 'write' && selectedImage)
  );
  
  startBtn.disabled = !canStart;
  
  // Show/hide warning for write mode
  warningPanel.style.display = currentMode === 'write' ? 'block' : 'none';
  
  // Update panels based on mode
  const sourcePanel = document.getElementById('source-panel');
  if (currentMode === 'write') {
    sourcePanel.querySelector('h2').textContent = 'Select Image File';
    refreshBtn.style.display = 'none';
  } else {
    sourcePanel.querySelector('h2').textContent = 'Select Source';
    refreshBtn.style.display = 'block';
  }
  
  statusSpan.textContent = currentMode === 'read' ? 'Select a drive to read from' : 'Select an image to write';
}

// Format bytes to human readable
function formatSize(bytes) {
  if (!bytes || bytes === 0) return 'Unknown size';
  
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let unitIndex = 0;
  let size = bytes;
  
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }
  
  return `${size.toFixed(1)} ${units[unitIndex]}`;
}

// Start
init();
