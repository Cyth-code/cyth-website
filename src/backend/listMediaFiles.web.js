// backend/listMediaFiles.web.js
// Lists every image in the named Media Manager folder(s) as "SKU,MediaID" lines,
// so the Wix media IDs can go into the product import CSV. Read-only: changes nothing.
//
// HOW TO RUN (Wix Editor > Code > Backend):
// 1. Create backend/listMediaFiles.web.js and paste this in.
// 2. Put your upload folder name(s) in FOLDERS.
// 3. Click the test (play) button next to listMediaFiles and run it with no arguments.
// 4. Copy the "csv" text from the result into a file (e.g. media_ids.csv) and send it to Claude.

import { Permissions, webMethod } from 'wix-web-module';
import { mediaManager } from 'wix-media-backend';

const FOLDERS = ['Images by SKU 4']; // add the second folder too if you used one, e.g. ['Images by SKU 4', 'Images by SKU 5']

async function findFolderIds(names) {
  const found = {};
  const queue = [undefined]; // root
  while (queue.length && Object.keys(found).length < names.length) {
    const parent = queue.shift();
    let skip = 0, page;
    do {
      page = await mediaManager.listFolders(parent ? { parentFolderId: parent } : {}, undefined, { limit: 100, skip });
      for (const f of page) {
        if (names.includes(f.folderName)) (found[f.folderName] ||= []).push(f.folderId);
        queue.push(f.folderId);
      }
      skip += page.length;
    } while (page.length === 100);
  }
  for (const n of names) {
    if (!found[n]) throw new Error(`Folder not found: "${n}"`);
    if (found[n].length > 1) throw new Error(`More than one folder named "${n}". Rename one so it is unique.`);
  }
  return names.map(n => found[n][0]);
}

export const listMediaFiles = webMethod(Permissions.Admin, async () => {
  const lines = ['SKU,MediaID,OriginalFileName,Folder'];
  const ids = await findFolderIds(FOLDERS);
  for (let k = 0; k < ids.length; k++) {
    let skip = 0, page;
    do {
      page = await mediaManager.listFiles({ parentFolderId: ids[k] }, undefined, { limit: 100, skip });
      for (const f of page) {
        if (f.mediaType !== 'image') continue;
        const orig = f.originalFileName || '';
        const sku = orig.replace(/\.(jpe?g|png|webp|gif)$/i, '').trim();
        lines.push([sku, f.fileName, orig, FOLDERS[k]].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','));
      }
      skip += page.length;
    } while (page.length === 100);
  }
  return { count: lines.length - 1, csv: lines.join('\n') };
});
