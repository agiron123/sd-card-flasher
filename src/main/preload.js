const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // Drive operations
  getDrives: () => ipcRenderer.invoke('get-drives'),
  getDriveInfo: (devicePath) => ipcRenderer.invoke('get-drive-info', devicePath),
  
  // Disk operations
  readDisk: (source, destination) => ipcRenderer.invoke('read-disk', source, destination),
  writeDisk: (source, destination) => ipcRenderer.invoke('write-disk', source, destination),
  
  // Dialogs
  selectDestination: () => ipcRenderer.invoke('select-destination'),
  selectImage: () => ipcRenderer.invoke('select-image'),
  
  // Progress listeners
  onReadProgress: (callback) => ipcRenderer.on('read-progress', (event, progress) => callback(progress)),
  onWriteProgress: (callback) => ipcRenderer.on('write-progress', (event, progress) => callback(progress))
});
