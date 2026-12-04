// ADD to src/backend/http-functions.js (create the file if it doesn't exist).
// If http-functions.js already exists, paste the imports at the top (skip any already there)
// and paste the rest at the bottom. Don't replace the existing functions.
//
// After the site is published, open in a browser:
//   https://www.cyth.com/_functions/listMediaFiles?key=YOUR_KEY
// It downloads media_ids.csv (SKU, MediaID, size, date, hash). Read-only: changes nothing.
// Delete this function afterwards.

import { ok, forbidden, serverError } from 'wix-http-functions';
import { mediaManager } from 'wix-media-backend';

const LIST_MEDIA_KEY = 'CHANGE-ME-to-a-long-random-string'; // pick any long random text
const LIST_MEDIA_FOLDERS = ['Images by SKU 4'];              // add a second folder if you used one

async function lm_findFolderIds(names) {
  const found = {};
  const queue = [undefined]; // root
  while (queue.length && Object.keys(found).length < names.length) {
    const parent = queue.shift();
    let skip = 0, page;
    do {
      page = await mediaManager.listFolders(parent ? { parentFolderId: parent } : {}, undefined, { limit: 100, skip });
      for (const f of page) {
        if (names.includes(f.folderName)) (found[f.folderName] = found[f.folderName] || []).push(f.folderId);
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

export async function get_listMediaFiles(request) {
  if (request.query.key !== LIST_MEDIA_KEY) return forbidden({ body: 'Forbidden' });
  try {
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = ['SKU,MediaID,OriginalFileName,Folder,Width,Height,SizeBytes,Created,Hash'];
    const ids = await lm_findFolderIds(LIST_MEDIA_FOLDERS);
    for (let k = 0; k < ids.length; k++) {
      let skip = 0, page;
      do {
        page = await mediaManager.listFiles({ parentFolderId: ids[k] }, undefined, { limit: 100, skip });
        for (const f of page) {
          if (f.mediaType !== 'image') continue;
          const orig = f.originalFileName || '';
          // Strip extension and copy markers like " (1)" or " - Copy" so re-uploads map to the same SKU.
          const sku = orig.replace(/\.(jpe?g|png|webp|gif)$/i, '').replace(/\s*\(\d+\)$/, '').replace(/\s*-\s*copy(\s*\d+)?$/i, '').trim();
          const created = f._createdDate ? new Date(f._createdDate).toISOString() : '';
          lines.push([sku, f.fileName, orig, LIST_MEDIA_FOLDERS[k], f.width, f.height, f.sizeInBytes, created, f.hash].map(q).join(','));
        }
        skip += page.length;
      } while (page.length === 100);
    }
    return ok({
      headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="media_ids.csv"' },
      body: lines.join('\n'),
    });
  } catch (e) {
    return serverError({ body: String(e && e.message || e) });
  }
}
