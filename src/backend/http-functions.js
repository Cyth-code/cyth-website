// REPLACE the old listMediaFiles code in src/backend/http-functions.js with this whole file
// (delete from the old 'const LIST_MEDIA_KEY' line down to the end of the old get_listMediaFiles function).
// Keep the two import lines only once at the top of the file.
// Original note: (create the file if it doesn't exist).
// If http-functions.js already exists, paste the imports at the top (skip any already there)
// and paste the rest at the bottom. Don't replace the existing functions.
//
// After the site is published, open in a browser:
//   https://www.cyth.com/_functions/listMediaFiles?key=YOUR_KEY
// It downloads media_ids.csv (SKU, MediaID, size, date, hash). Read-only: changes nothing.
// Delete this function afterwards.

import { ok, forbidden, serverError } from 'wix-http-functions';
import { mediaManager } from 'wix-media-backend';

const LIST_MEDIA_KEY = 'meuSa7DyAxGfVg5X8vPhy1DfQtCCrd29';
// Path to each upload folder, from the top of Media Manager. Each name only needs to START
// with the text given, so '_CORE Site' matches the full name of that top folder.
const LIST_MEDIA_PATHS = [
  ['_CORE Site Media', 'eCommerce', 'Copy of NI Product Documents', 'Docs by SKU'],
  ['_CORE Site Media', 'eCommerce', 'Copy of NI Product Documents', 'Docs by SKU 2'],
  ['_CORE Site Media', 'eCommerce', 'Copy of NI Product Documents', 'Docs by SKU 3'],
];

// Walks the path one level at a time (a few calls instead of scanning every folder, which timed out).
async function lm_folderIdForPath(path) {
  let parent;
  for (const name of path) {
    let skip = 0, page, matches = [], seen = [];
    do {
      page = await mediaManager.listFolders(parent ? { parentFolderId: parent } : {}, undefined, { limit: 100, skip });
      seen.push(...page.map(f => f.folderName));
      matches.push(...page.filter(f => f.folderName === name || f.folderName.toLowerCase().includes(name.toLowerCase())));
      skip += page.length;
    } while (page.length === 100);
    const exact = matches.filter(f => f.folderName === name);
    const pick = exact.length === 1 ? exact : matches;
    if (pick.length === 0) throw new Error(`Folder not found: "${name}" (in path ${path.join(' > ')}). Folders at this level: ${seen.join(' | ') || '(none)'}`);
    if (pick.length > 1) throw new Error(`More than one folder matches "${name}": ${pick.map(f => f.folderName).join(', ')}`);
    parent = pick[0].folderId;
  }
  return parent;
}

export async function get_listMediaFiles(request) {
  if (request.query.key !== LIST_MEDIA_KEY) return forbidden({ body: 'Forbidden' });
  try {
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = ['SKU,MediaID,OriginalFileName,Folder,Width,Height,SizeBytes,Created,Hash,MediaType,FileUrl'];
    const ids = [];
    for (const p of LIST_MEDIA_PATHS) ids.push(await lm_folderIdForPath(p));
    for (let k = 0; k < ids.length; k++) {
      let skip = 0, page;
      do {
        page = await mediaManager.listFiles({ parentFolderId: ids[k] }, undefined, { limit: 100, skip });
        for (const f of page) {
          if (f.mediaType !== 'image' && f.mediaType !== 'document') continue;
          const orig = f.originalFileName || '';
          // Strip extension and copy markers like " (1)" or " - Copy" so re-uploads map to the same SKU.
          const sku = orig.replace(/\.(jpe?g|png|webp|gif|pdf)$/i, '').replace(/_(Specifications|Getting_Started|User_Guide|User_Manual)$/i, '').replace(/\s*\(\d+\)$/, '').replace(/\s*-\s*copy(\s*\d+)?$/i, '').trim();
          const created = f._createdDate ? new Date(f._createdDate).toISOString() : '';
          lines.push([sku, f.fileName, orig, LIST_MEDIA_PATHS[k][LIST_MEDIA_PATHS[k].length - 1], f.width, f.height, f.sizeInBytes, created, f.hash, f.mediaType, f.fileUrl].map(q).join(','));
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
