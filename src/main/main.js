const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const { exec, spawn } = require('child_process');
const fs = require('fs');
const log = require('electron-log');

// Configure logging
log.transports.file.level = 'info';
log.transports.console.level = 'debug';
log.info('SD Card Flasher starting...');

// Global exception handler
process.on('uncaughtException', (error) => {
  log.error('Uncaught Exception:', error);
  app.exit(1);
});

process.on('unhandledRejection', (reason) => {
  log.error('Unhandled Rejection:', reason);
});

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 800,
    height: 600,
    minWidth: 600,
    minHeight: 400,
    backgroundColor: '#1a1a2e',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  
  // Open DevTools in development
  if (process.argv.includes('--enable-logging')) {
    mainWindow.webContents.openDevTools();
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  log.info('Main window created');
}

// List available drives
function listDrives() {
  return new Promise((resolve, reject) => {
    const drives = [];
    
    if (process.platform === 'win32') {
      // Windows: use wmic to get drive info
      exec('wmic logicaldisk get Caption,Size,DriveType,VolumeName /format:csv', (error, stdout) => {
        if (error) {
          log.error('wmic error:', error);
          resolve([]);
          return;
        }
        
        try {
          const lines = stdout.split('\n').filter(line => line.trim());
          // Skip header line
          for (let i = 1; i < lines.length; i++) {
            const parts = lines[i].split(',');
            if (parts.length >= 4) {
              const caption = parts[1]?.trim(); // e.g., "C:"
              const driveType = parseInt(parts[2]?.trim() || '0');
              const size = parseInt(parts[3]?.trim() || '0');
              const volumeName = parts[4]?.trim() || '';
              
              // DriveType: 2=Removable, 3=Local, 4=Network, 5=CD-ROM
              // We want removable drives (SD cards, USB) - Type 2
              if (caption && (driveType === 2 || driveType === 3)) {
                drives.push({
                  device: `\\\\.\\${caption}`,  // Windows device path
                  name: volumeName || caption,
                  size: size,
                  mountpoint: caption + '\\',
                  platform: 'windows'
                });
              }
            }
          }
        } catch (e) {
          log.error('Parse error:', e);
        }
        resolve(drives);
      });
    } else if (process.platform === 'darwin') {
      // macOS: use diskutil
      exec('diskutil list -plist external physical', (error, stdout) => {
        if (error) {
          log.error('diskutil error:', error);
          resolve([]);
          return;
        }
        
        try {
          const plist = stdout;
          // Simple parsing - look for disk entries
          const diskMatch = plist.match(/<key>DiskUUID<\/key>\s*<string>([^<]+)<\/string>/g);
          const sizeMatch = plist.match(/<key>Size<\/key>\s*<integer>([^<]+)<\/integer>/g);
          const nameMatch = plist.match(/<key>VolumeName<\/key>\s*<string>([^<]+)<\/string>/g);
          
          // Alternative: use diskutil info
          exec('diskutil list external physical', (err, out) => {
            if (err) {
              resolve([]);
              return;
            }
            
            const lines = out.split('\n');
            let currentDisk = null;
            
            lines.forEach(line => {
              const diskMatch = line.match(/^\/dev\/disk(\d+)/);
              if (diskMatch) {
                currentDisk = {
                  device: `/dev/disk${diskMatch[1]}`,
                  name: `Disk ${diskMatch[1]}`,
                  size: 0,
                  mountpoint: null
                };
              }
              
              if (line.includes('*') && currentDisk) {
                drives.push(currentDisk);
                currentDisk = null;
              }
            });
            
            resolve(drives);
          });
        } catch (e) {
          log.error('Parse error:', e);
          resolve([]);
        }
      });
    } else if (process.platform === 'linux') {
      exec('lsblk -J -o NAME,SIZE,TYPE,MOUNTPOINT,PKNAME', (error, stdout) => {
        if (error) {
          log.error('lsblk error:', error);
          resolve([]);
          return;
        }
        
        try {
          const info = JSON.parse(stdout);
          info.blockdevices.forEach(disk => {
            if (disk.type === 'disk') {
              drives.push({
                device: `/dev/${disk.name}`,
                name: `/dev/${disk.name}`,
                size: parseInt(disk.size) || 0,
                mountpoint: disk.mountpoint || null
              });
            }
          });
        } catch (e) {
          log.error('Parse error:', e);
        }
        resolve(drives);
      });
    } else {
      // Windows - would need drivelist or similar
      resolve([]);
    }
  });
}

// Get detailed drive info
function getDriveInfo(devicePath) {
  return new Promise((resolve, reject) => {
    if (process.platform === 'win32') {
      // Windows: extract drive letter from device path
      const driveLetter = devicePath.replace(/\\\\\.\\/, '').replace(/\\$/, '');
      exec(`wmic logicaldisk where "Caption='${driveLetter}'" get Size,FileSystem,FreeSpace,VolumeName /format:csv`, (error, stdout) => {
        if (error) {
          reject(error);
          return;
        }
        
        try {
          const lines = stdout.split('\n').filter(line => line.trim());
          if (lines.length >= 2) {
            const parts = lines[1].split(',');
            const size = parseInt(parts[1]?.trim() || '0');
            const freeSpace = parseInt(parts[2]?.trim() || '0');
            const filesystem = parts[3]?.trim() || 'Unknown';
            const volumeName = parts[4]?.trim() || '';
            
            resolve({
              device: devicePath,
              name: volumeName || driveLetter,
              size: size,
              freeSpace: freeSpace,
              mountpoint: driveLetter + '\\',
              filesystem: filesystem
            });
          } else {
            resolve({ device: devicePath, name: driveLetter, size: 0 });
          }
        } catch (e) {
          reject(e);
        }
      });
    } else if (process.platform === 'darwin') {
      exec(`diskutil info "${devicePath}"`, (error, stdout) => {
        if (error) {
          reject(error);
          return;
        }
        
        const info = {};
        stdout.split('\n').forEach(line => {
          const match = line.match(/^\s*([^:]+):\s*(.+)$/);
          if (match) {
            info[match[1].trim()] = match[2].trim();
          }
        });
        
        resolve({
          device: devicePath,
          name: info['Volume Name'] || info['Device Identifier'] || devicePath,
          size: parseInt(info['Total Size'] || '0') || 0,
          mountpoint: info['Mount Point'] || null,
          filesystem: info['Filesystem'] || 'Unknown'
        });
      });
    } else {
      resolve({ device: devicePath, name: devicePath, size: 0 });
    }
  });
}

// Read disk to image
function readDisk(source, destination, progressCallback) {
  return new Promise((resolve, reject) => {
    log.info(`Reading ${source} to ${destination}`);
    
    if (process.platform === 'win32') {
      // Windows: use dd if available, otherwise use PowerShell
      // First try dd (if installed via Chocolatey or Git Bash)
      const useDd = spawn('where', ['dd']);
      
      useDd.on('close', (code) => {
        if (code === 0) {
          // dd is available, use it
          const args = ['if=' + source, 'of=' + destination, 'bs=4M', 'status=progress'];
          const dd = spawn('dd', args);
          
          dd.stderr.on('data', (data) => {
            const output = data.toString();
            log.info('dd output:', output);
            progressCallback(output);
          });
          
          dd.on('close', (code) => {
            if (code === 0) {
              resolve();
            } else {
              reject(new Error(`dd exited with code ${code}`));
            }
          });
          
          dd.on('error', reject);
        } else {
          // dd not available, try PowerShell
          log.info('dd not found, trying PowerShell...');
          readDiskPowerShell(source, destination, progressCallback)
            .then(resolve)
            .catch(reject);
        }
      });
    } else {
      // macOS/Linux: use dd
      const args = ['if=' + source, 'of=' + destination, 'bs=4M', 'status=progress'];
      
      if (process.platform === 'darwin') {
        args.push('conv=sparse');
      }
      
      const dd = spawn('dd', args);
      
      dd.stderr.on('data', (data) => {
        const output = data.toString();
        log.info('dd output:', output);
        progressCallback(output);
      });
      
      dd.on('close', (code) => {
        if (code === 0) {
          resolve();
        } else {
          reject(new Error(`dd exited with code ${code}`));
        }
      });
      
      dd.on('error', reject);
    }
  });
}

// PowerShell-based disk read for Windows
function readDiskPowerShell(source, destination, progressCallback) {
  return new Promise((resolve, reject) => {
    // Convert \\.\E: to device path
    const devicePath = source.replace(/\\\\\./, '\\\\.\\PHYSICALDRIVE');
    const driveLetter = source.replace(/\\\\\.\\/, '').replace(/\\$/, '');
    
    log.info(`PowerShell: Reading ${devicePath} to ${destination}`);
    
    const ps = spawn('powershell.exe', [
      '-NoProfile',
      '-Command',
      `
      $source = '${devicePath}'
      $dest = '${destination}'
      $size = (Get-Disk -Number $source.Replace('\\\\.\\PHYSICALDRIVE','')).Size
      $blockSize = 4MB
      $buffer = New-Object byte[] $blockSize
      $stream = [System.IO.File]::Create($dest)
      $disk = Get-Disk -Number $source.Replace('\\\\.\\PHYSICALDRIVE','')
      $reader = New-Object System.IO.FileStream($source, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
      $total = 0
      $bytesRead = 0
      do {
        $bytesRead = $reader.Read($buffer, 0, $blockSize)
        if ($bytesRead -gt 0) {
          $stream.Write($buffer, 0, $bytesRead)
          $total += $bytesRead
          $percent = [math]::Round(($total / $size) * 100)
          Write-Output "Progress: $percent% ($total / $size bytes)"
        }
      } while ($bytesRead -gt 0)
      $reader.Close()
      $stream.Close()
      Write-Output "Complete"
      `
    ]);
    
    ps.stdout.on('data', (data) => {
      const output = data.toString();
      log.info('PowerShell:', output);
      progressCallback(output);
    });
    
    ps.stderr.on('data', (data) => {
      const output = data.toString();
      log.error('PowerShell error:', output);
    });
    
    ps.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`PowerShell exited with code ${code}`));
      }
    });
    
    ps.on('error', reject);
  });
}

// Write image to disk
function writeDisk(source, destination, progressCallback) {
  return new Promise((resolve, reject) => {
    log.info(`Writing ${source} to ${destination}`);
    
    if (process.platform === 'win32') {
      // Windows: check for dd first
      const useDd = spawn('where', ['dd']);
      
      useDd.on('close', (code) => {
        if (code === 0) {
          const args = ['if=' + source, 'of=' + destination, 'bs=4M', 'status=progress', 'conv=sync'];
          const dd = spawn('dd', args);
          
          dd.stderr.on('data', (data) => {
            const output = data.toString();
            log.info('dd output:', output);
            progressCallback(output);
          });
          
          dd.on('close', (code) => {
            if (code === 0) {
              resolve();
            } else {
              reject(new Error(`dd exited with code ${code}`));
            }
          });
          
          dd.on('error', reject);
        } else {
          // dd not available, try PowerShell
          log.info('dd not found, trying PowerShell...');
          writeDiskPowerShell(source, destination, progressCallback)
            .then(resolve)
            .catch(reject);
        }
      });
    } else {
      // macOS/Linux: use dd
      const args = ['if=' + source, 'of=' + destination, 'bs=4M', 'status=progress', 'conv=sync'];
      
      const dd = spawn('dd', args);
      
      dd.stderr.on('data', (data) => {
        const output = data.toString();
        log.info('dd output:', output);
        progressCallback(output);
      });
      
      dd.on('close', (code) => {
        if (code === 0) {
          resolve();
        } else {
          reject(new Error(`dd exited with code ${code}`));
        }
      });
      
      dd.on('error', reject);
    }
  });
}

// PowerShell-based disk write for Windows
function writeDiskPowerShell(source, destination, progressCallback) {
  return new Promise((resolve, reject) => {
    // Convert \\.\E: to device path or use physical drive number
    let targetPath = destination;
    if (destination.match(/^[A-Z]:/i)) {
      // It's a drive letter, convert to physical device
      const driveLetter = destination.charAt(0);
      targetPath = `\\\\.\\PhysicalDrive${driveLetter}`;
    }
    
    log.info(`PowerShell: Writing ${source} to ${targetPath}`);
    
    const ps = spawn('powershell.exe', [
      '-NoProfile',
      '-Command',
      `
      $source = '${source}'
      $dest = '${targetPath}'
      $fileInfo = Get-Item $source
      $size = $fileInfo.Length
      $blockSize = 4MB
      $buffer = New-Object byte[] $blockSize
      $stream = [System.IO.File]::OpenRead($source)
      $writer = New-Object System.IO.FileStream($dest, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Write, [System.IO.FileShare]::Write)
      $total = 0
      $bytesRead = 0
      do {
        $bytesRead = $stream.Read($buffer, 0, $blockSize)
        if ($bytesRead -gt 0) {
          $writer.Write($buffer, 0, $bytesRead)
          $total += $bytesRead
          $percent = [math]::Round(($total / $size) * 100)
          Write-Output "Progress: $percent% ($total / $size bytes)"
        }
      } while ($bytesRead -gt 0)
      $stream.Close()
      $writer.Flush()
      $writer.Close()
      Write-Output "Complete"
      `
    ]);
    
    ps.stdout.on('data', (data) => {
      const output = data.toString();
      log.info('PowerShell:', output);
      progressCallback(output);
    });
    
    ps.stderr.on('data', (data) => {
      const output = data.toString();
      log.error('PowerShell error:', output);
    });
    
    ps.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`PowerShell exited with code ${code}`));
      }
    });
    
    ps.on('error', reject);
  });
}

// IPC Handlers
ipcMain.handle('get-drives', async () => {
  log.info('Getting drives...');
  try {
    const drives = await listDrives();
    log.info('Found drives:', drives);
    return drives;
  } catch (error) {
    log.error('Error getting drives:', error);
    return [];
  }
});

ipcMain.handle('get-drive-info', async (event, devicePath) => {
  try {
    return await getDriveInfo(devicePath);
  } catch (error) {
    log.error('Error getting drive info:', error);
    return null;
  }
});

ipcMain.handle('read-disk', async (event, source, destination) => {
  try {
    await readDisk(source, destination, (progress) => {
      mainWindow.webContents.send('read-progress', progress);
    });
    return { success: true };
  } catch (error) {
    log.error('Error reading disk:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('write-disk', async (event, source, destination) => {
  try {
    await writeDisk(source, destination, (progress) => {
      mainWindow.webContents.send('write-progress', progress);
    });
    return { success: true };
  } catch (error) {
    log.error('Error writing disk:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('select-destination', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory', 'createDirectory'],
    title: 'Select destination folder'
  });
  
  if (result.canceled) {
    return null;
  }
  return result.filePaths[0];
});

ipcMain.handle('select-image', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    title: 'Select image file',
    filters: [
      { name: 'Disk Images', extensions: ['img', 'iso', 'dmg'] },
      { name: 'All Files', extensions: ['*'] }
    ]
  });
  
  if (result.canceled) {
    return null;
  }
  return result.filePaths[0];
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (mainWindow === null) {
    createWindow();
  }
});

log.info('Main process initialized');
