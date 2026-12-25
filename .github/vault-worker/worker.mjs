// ========================================
// THE VIOLETS VAULT API – VERSION 1.6
// ========================================

// ========================================
// KONFIGURATION
// ========================================
const ORIGIN = "https://handerslanger.github.io";
const PROJECT = "the-violets-backstage";
const GB = 1000000000;
const MAX_UPLOAD = 95000000;

const CATEGORIES = [
  "studio",
  "media",
  "documents",
  "attachments",
  "profiles"
];

const LIMITS = [10, 20, 50, 100, 250, 500];

// ========================================
// AUTOMATISCHE SPEICHERBEREINIGUNG
// ========================================

// Manuell: alle offenen Multipart-Reservierungen, auch laufende Uploads.
// Automatisch: unverändert erst nach 24 Stunden Inaktivität.
// Finalisierung und fertige Dateien bleiben geschützt.
const cleanupFilter = kind => "f.status='pending' AND m.state IN ('open','aborting')" + (kind === 'manual' ? "" : " AND m.created_at < datetime('now','-24 hours')");
async function cleanupPreview(env) {
  const row=await env.DB.prepare(`SELECT COUNT(*) AS count, COALESCE(SUM(f.size_bytes),0) AS bytes FROM storage_files f JOIN multipart_sessions m ON m.id=f.id WHERE ${cleanupFilter('manual')}`).first();
  const logs=await env.DB.prepare("SELECT kind, finished_at, freed_bytes FROM vault_cleanup_log ORDER BY finished_at DESC, id DESC LIMIT 100").all();
  return {...row,lastAutomatic:logs.results.find(x=>x.kind==='automatic')||null,lastManual:logs.results.find(x=>x.kind==='manual')||null};
}
async function cleanUploads(env, kind='automatic') {
  const rows=await env.DB.prepare(`SELECT f.id,f.object_key,f.size_bytes,m.upload_id FROM storage_files f JOIN multipart_sessions m ON m.id=f.id WHERE ${cleanupFilter(kind)} LIMIT 50`).all();
  let freedBytes=0, count=0, failed=0;
  for(const f of rows.results){
    try {
      const claim=await env.DB.prepare(`UPDATE multipart_sessions SET state='aborting', created_at=CURRENT_TIMESTAMP WHERE id=? AND state IN ('open','aborting') AND EXISTS (SELECT 1 FROM storage_files WHERE id=? AND status='pending') ${kind==='manual'?'':"AND created_at < datetime('now','-24 hours')"}`).bind(f.id,f.id).run();
      if(claim.meta.changes!==1)continue;
      if(await env.VAULT.head(f.object_key)){failed++;continue;}
      try{await env.VAULT.resumeMultipartUpload(f.object_key,f.upload_id).abort()}catch(e){if(!/not found|does not exist|no such upload|10024/i.test(String(e.message)))throw e;}
      const result=await env.DB.batch([env.DB.prepare(`DELETE FROM storage_files WHERE id=? AND status='pending' AND EXISTS (SELECT 1 FROM multipart_sessions WHERE id=? AND state='aborting')`).bind(f.id,f.id),env.DB.prepare(`DELETE FROM multipart_sessions WHERE id=? AND state='aborting' AND NOT EXISTS (SELECT 1 FROM storage_files WHERE id=?)`).bind(f.id,f.id)]);
      if(result[0].meta.changes===1){count++;freedBytes+=Number(f.size_bytes)}
    }catch(e){failed++;console.error('Cleanup failed',f.id,e.message)}
  }
  await env.DB.prepare('INSERT INTO vault_cleanup_log(kind,freed_bytes) VALUES (?,?)').bind(kind,freedBytes).run();
  return {count,freedBytes,failed};
}

// ========================================
// WORKER – CRON UND HTTP-SCHNITTSTELLE
// ========================================

export default {
  async scheduled(event, env, ctx) { ctx.waitUntil(cleanUploads(env)); },
  async fetch(request, env) {
    // ========================================
    // CORS UND HTTP-ANTWORTEN
    // ========================================
    const headers = {
      "Access-Control-Allow-Origin": ORIGIN,
      "Access-Control-Allow-Methods":
        "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers":
        "Authorization, Content-Type, Range",
      "Access-Control-Expose-Headers":
        "Content-Length, Content-Range, Content-Disposition",
      "Cache-Control": "no-store",
      "Vary": "Origin"
    };

    const reply = (data, status = 200) =>
      new Response(JSON.stringify(data), {
        status,
        headers: {
          ...headers,
          "Content-Type": "application/json"
        }
      });

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers
      });
    }

    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    if (path === "/" && method === "GET") {
      return reply({
        service: "The Violets Vault API",
        status: "online",
        version: "1.6",
        features: { mediaThumbnails: true }
      });
    }

    try {
      // ========================================
      // FIREBASE-AUTHENTIFIZIERUNG UND MITGLIEDSCHAFT
      // ========================================

      const auth = request.headers.get("Authorization");

      if (!auth || !auth.startsWith("Bearer ")) {
        return reply({ error: "Unauthorized" }, 401);
      }

      let uid;

      try {
        const parts = auth.slice(7).split(".");

        if (parts.length !== 3) {
          throw new Error("Invalid token");
        }

        const payload = parts[1]
          .replace(/-/g, "+")
          .replace(/_/g, "/");

        const claims = JSON.parse(atob(payload));
        uid = claims.sub;

        if (
          typeof uid !== "string" ||
          !uid ||
          uid.includes("/") ||
          uid.length > 128 ||
          claims.aud !== PROJECT ||
          claims.iss !==
            `https://securetoken.google.com/${PROJECT}` ||
          claims.exp <= Date.now() / 1000
        ) {
          throw new Error("Invalid token");
        }
      } catch {
        return reply({ error: "Invalid token" }, 401);
      }

      // Firestore validates the Firebase token

      const profile = await fetch(
        `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/users/${encodeURIComponent(uid)}`,
        {
          headers: {
            Authorization: auth
          }
        }
      );

      if (!profile.ok) {
        return reply({ error: "Access denied" }, 403);
      }

const user = await profile.json();
const role = user.fields?.role?.stringValue;

// Nur aktive und freigeschaltete Nutzer zulassen

if (
  user.fields?.active?.booleanValue !== true ||
  !["admin", "member", "finance", "rent", "guest"].includes(role)
) {
  return reply({ error: "Access denied" }, 403);
}

const isAdmin = role === "admin";
const isGuest = role === "guest";

// ========================================
// GASTBERECHTIGUNGEN
// ========================================

if (isGuest) {

  const guestCategories = [
    "studio",
    "media",
    "documents"
  ];

  const category = url.searchParams.get("category");

  const allowedGuestRequest =
    method === "GET" &&
    (path === "/folders" || path === "/files") &&
    guestCategories.includes(category);

  if (!allowedGuestRequest) {
    return reply({
      error: "Guest access denied",
      message: "Look, but don't touch!"
    }, 403);
  }
}

      // ========================================
      // VERBINDUNGSTEST
      // ========================================

      if (path === "/check" && method === "GET") {
        const objects = await env.VAULT.list({ limit: 1 });

        const settings = await env.DB.prepare(
          "SELECT * FROM storage_settings WHERE id = 1"
        ).first();

        return reply({
          status: "authorized",
          storage: "connected",
          database: "connected",
          role,
          empty: objects.objects.length === 0,
          limit: settings.limit_bytes
        });
      }

      // ========================================
      // SPEICHERSTATISTIK
      // ========================================

      // ========================================
      // ADMIN – MANUELLE SPEICHERBEREINIGUNG
      // ========================================
      if (path === "/storage/cleanup") {
        if (!isAdmin) return reply({error:"Forbidden"},403);
        if (method === "GET") return reply(await cleanupPreview(env));
        if (method === "POST") return reply(await cleanUploads(env,"manual"));
        return reply({error:"Method not allowed"},405);
      }

      if (path === "/storage" && method === "GET") {
        const settings = await env.DB.prepare(
          "SELECT * FROM storage_settings WHERE id = 1"
        ).first();

        const usage = await env.DB.prepare(`
          SELECT
            category,
            status,
            SUM(size_bytes) AS bytes,
            COUNT(*) AS files
          FROM storage_files
          GROUP BY category, status
        `).all();

        const total = usage.results.reduce(
          (sum, row) => sum + Number(row.bytes), 0
        );

        const completed = usage.results
          .filter(row => row.status === "completed")
          .reduce(
            (sum, row) => sum + Number(row.bytes), 0
          );

        return reply({
          limit: settings.limit_bytes,
          used: total,
          completed,
          reserved: total - completed,
          warningPercent: settings.warning_percent,
          percent: total / settings.limit_bytes * 100,
          categories: usage.results,
          isAdmin
        });
      }

      // ========================================
      // SPEICHERLIMIT – NUR ADMIN
      // ========================================

      if (path === "/storage/limit" && method === "PUT") {
        if (!isAdmin) {
          return reply({ error: "Admin required" }, 403);
        }

        const data = await request.json();
        const limitGB = Number(data.limitGB);

        if (!LIMITS.includes(limitGB)) {
          return reply({ error: "Invalid limit" }, 400);
        }

        const limit = limitGB * GB;

        const result = await env.DB.prepare(`
          UPDATE storage_settings
          SET limit_bytes = ?,
              updated_at = CURRENT_TIMESTAMP,
              updated_by = ?
          WHERE id = 1
          AND ? >= (
            SELECT COALESCE(SUM(size_bytes), 0)
            FROM storage_files
          )
        `).bind(limit, uid, limit).run();

        if (result.meta.changes !== 1) {
          return reply({
            error: "Limit below current storage usage"
          }, 409);
        }

        return reply({
          success: true,
          limit,
          limitGB
        });
      }

      // ========================================
      // ORDNERVERWALTUNG
      // ========================================

      const folderId = v =>
        v === null ||
        (
          typeof v === "string" &&
          /^[a-f0-9-]{36}$/.test(v)
        );

      const folderName = v =>
        typeof v === "string" &&
        v.trim().length > 0 &&
        v.trim().length <= 120 &&
        !/[/\\\x00-\x1f\x7f]/.test(v) &&
        ![".", ".."].includes(v.trim());

      const folderCats = [
        "studio",
        "media",
        "documents"
      ];

      // ========================================
      // ORDNER AUFLISTEN
      // ========================================

      if (path === "/folders" && method === "GET") {
        const category = url.searchParams.get("category");

        if (!folderCats.includes(category)) {
          return reply({
            error: "Invalid category"
          }, 400);
        }

        const rows = await env.DB.prepare(`
          SELECT *
          FROM storage_folders
          WHERE category = ?
          ORDER BY name COLLATE NOCASE, id
        `).bind(category).all();

        return reply({
          folders: rows.results
        });
      }

      // ========================================
      // ORDNER ERSTELLEN
      // ========================================

      if (path === "/folders" && method === "POST") {
        const d = await request.json();
        const parent = d.parent_id ?? null;

        if (
          !folderCats.includes(d.category) ||
          !folderId(parent) ||
          !folderName(d.name)
        ) {
          return reply({
            error: "Invalid folder"
          }, 400);
        }

        const id = crypto.randomUUID();

        const r = await env.DB.prepare(`
          INSERT INTO storage_folders (
            id,
            category,
            parent_id,
            name,
            created_by
          )
          SELECT ?, ?, ?, ?, ?
          WHERE (
            ? IS NULL OR EXISTS (
              SELECT 1
              FROM storage_folders
              WHERE id = ? AND category = ?
            )
          )
          AND NOT EXISTS (
            SELECT 1
            FROM storage_folders
            WHERE category = ?
            AND parent_id IS ?
            AND name = ? COLLATE NOCASE
          )
        `).bind(
          id,
          d.category,
          parent,
          d.name.trim(),
          uid,
          parent,
          parent,
          d.category,
          d.category,
          parent,
          d.name.trim()
        ).run();

        if (r.meta.changes !== 1) {
          return reply({
            error: "Parent missing or name already exists"
          }, 409);
        }

        return reply({
          id,
          success: true
        }, 201);
      }

      const fm = path.match(
        /^\/folders\/([a-f0-9-]{36})$/
      );

      // ========================================
      // ORDNER UMBENENNEN ODER VERSCHIEBEN
      // ========================================

      if (fm && method === "PUT") {
        const d = await request.json();

        if (
          !folderId(d.parent_id) ||
          !folderName(d.name)
        ) {
          return reply({
            error: "Invalid folder"
          }, 400);
        }

        const r = await env.DB.prepare(`
          WITH RECURSIVE descendants(id) AS (
            SELECT id
            FROM storage_folders
            WHERE id = ?

            UNION

            SELECT f.id
            FROM storage_folders f
            JOIN descendants x
            ON f.parent_id = x.id
          )

          UPDATE storage_folders
          SET name = ?, parent_id = ?
          WHERE id = ?

          AND (
            ? IS NULL OR EXISTS (
              SELECT 1
              FROM storage_folders p
              WHERE p.id = ?
              AND p.category = storage_folders.category
            )
          )

          AND NOT EXISTS (
            SELECT 1
            FROM descendants
            WHERE id = ?
          )

          AND NOT EXISTS (
            SELECT 1
            FROM storage_folders s
            WHERE s.id <> storage_folders.id
            AND s.category = storage_folders.category
            AND s.parent_id IS ?
            AND s.name = ? COLLATE NOCASE
          )
        `).bind(
          fm[1],
          d.name.trim(),
          d.parent_id,
          fm[1],
          d.parent_id,
          d.parent_id,
          d.parent_id,
          d.parent_id,
          d.name.trim()
        ).run();

        return r.meta.changes === 1
          ? reply({ success: true })
          : reply({
              error: "Invalid destination or duplicate name"
            }, 409);
      }

      // ========================================
      // LEERE ORDNER LÖSCHEN
      // ========================================

      if (fm && method === "DELETE") {
        const r = await env.DB.prepare(`
          DELETE FROM storage_folders
          WHERE id = ?

          AND NOT EXISTS (
            SELECT 1
            FROM storage_folders
            WHERE parent_id = ?
          )

          AND NOT EXISTS (
            SELECT 1
            FROM storage_files
            WHERE folder_id = ?
          )
        `).bind(
          fm[1],
          fm[1],
          fm[1]
        ).run();

        return r.meta.changes === 1
          ? reply({ success: true })
          : reply({
              error: "Folder not empty or missing"
            }, 409);
      }

      // ========================================
      // DATEIEN AUFLISTEN
      // ========================================

      if (path === "/files" && method === "GET") {
        const category = url.searchParams.get("category");

        if (category && !CATEGORIES.includes(category)) {
          return reply({ error: "Invalid category" }, 400);
        }

        const offset = Math.max(
          0, Number(url.searchParams.get("offset")) || 0
        );

        const result = category
          ? await env.DB.prepare(`
              SELECT id, filename, category, size_bytes,
                     content_type, uploaded_by, created_at,
                     folder_id
              FROM storage_files
              WHERE status = 'completed' AND category = ?
              ORDER BY created_at DESC, id DESC
              LIMIT 100 OFFSET ?
            `).bind(category, offset).all()
          : await env.DB.prepare(`
              SELECT id, filename, category, size_bytes,
                     content_type, uploaded_by, created_at,
                     folder_id
              FROM storage_files
              WHERE status = 'completed'
              ORDER BY created_at DESC, id DESC
              LIMIT 100 OFFSET ?
            `).bind(offset).all();

        return reply({
          files: result.results,
          nextOffset: result.results.length === 100
            ? offset + 100
            : null
        });
      }


// ========================================
// MULTIPART-UPLOAD
// ========================================

const PART = 50000000;
const MAX_LARGE = 2000000000;

if (path === '/multipart/start' && method === 'POST') {

  const d = await request.json();
  const {category, filename, size} = d;
  const folder = d.folder_id ?? null;

  const contentType = String(
    d.content_type || 'application/octet-stream'
  ).slice(0, 200);

  if (
    !folderCats.includes(category) ||
    !folderId(folder) ||
    typeof filename !== 'string' ||
    !filename ||
    filename.length > 255 ||
    /[/\\\x00-\x1f\x7f]/.test(filename) ||
    !Number.isSafeInteger(size) ||
    size <= 0 ||
    size > MAX_LARGE
  ) {
    return reply({error: 'Invalid upload'}, 400);
  }

  const id = crypto.randomUUID();
  const key = `${category}/${id}`;

  const reservation = await env.DB.prepare(`
    INSERT INTO storage_files (
      id, object_key, filename, category,
      size_bytes, content_type, uploaded_by,
      status, folder_id
    )
    SELECT ?,?,?,?,?,?,?,'pending',?
    FROM storage_settings
    WHERE id = 1

    AND (
      ? IS NULL OR EXISTS (
        SELECT 1 FROM storage_folders
        WHERE id = ? AND category = ?
      )
    )

    AND limit_bytes >= ? + (
      SELECT COALESCE(SUM(size_bytes), 0)
      FROM storage_files
    )
  `).bind(
    id, key, filename, category,
    size, contentType, uid,
    folder, folder, folder, category, size
  ).run();

  if (reservation.meta.changes !== 1) {
    return reply({
      error: 'Storage limit reached or folder missing'
    }, 409);
  }

  let upload;

  try {

    upload = await env.VAULT.createMultipartUpload(
      key,
      {httpMetadata: {contentType}}
    );

    await env.DB.prepare(`
      INSERT INTO multipart_sessions (id, upload_id)
      VALUES (?,?)
    `).bind(id, upload.uploadId).run();

    return reply({
      id,
      partSize: PART
    }, 201);

  } catch (e) {

    if (upload) await upload.abort();

    await env.DB.prepare(`
      DELETE FROM storage_files
      WHERE id = ? AND status = 'pending'
    `).bind(id).run();

    throw e;
  }
}

const mp = path.match(
  /^\/multipart\/([a-f0-9-]{36})(?:\/(\d+|complete))?$/
);

if (mp) {

  const id = mp[1];
  const action = mp[2];

  const f = await env.DB.prepare(`
    SELECT f.*, m.upload_id, m.state AS mp_state
    FROM storage_files f
    JOIN multipart_sessions m ON m.id = f.id
    WHERE f.id = ? AND f.uploaded_by = ?
  `).bind(id, uid).first();

  if (!f) {
    if(method==='DELETE' && !action) return reply({success:true});
    return reply({error: 'Upload not found'}, 404);
  }

  const upload = env.VAULT.resumeMultipartUpload(
    f.object_key,
    f.upload_id
  );

  // ========================================
  // DATEIPAKET ÜBERTRAGEN
  // ========================================

  if (
    method === 'PUT' &&
    /^\d+$/.test(action || '') &&
    f.mp_state === 'open'
  ) {

    const n = Number(action);
    const count = Math.ceil(f.size_bytes / PART);

    const expected = Math.min(
      PART,
      f.size_bytes - (n - 1) * PART
    );

    if (
      n < 1 ||
      n > count ||
      Number(request.headers.get('Content-Length'))
        !== expected ||
      !request.body
    ) {
      return reply({error: 'Invalid part size'}, 400);
    }

    const touch=await env.DB.prepare(`UPDATE multipart_sessions SET created_at=CURRENT_TIMESTAMP WHERE id=? AND state='open'`).bind(id).run();
    if(touch.meta.changes!==1) return reply({error:'Upload expired'},409);
    const stream = new FixedLengthStream(expected);

    const [, part] = await Promise.all([
      request.body.pipeTo(stream.writable),
      upload.uploadPart(n, stream.readable)
    ]);

    return reply(part);
  }

  // ========================================
  // DATEIPAKETE ZUSAMMENFÜHREN
  // ========================================

  if (method === 'POST' && action === 'complete') {

    const d = await request.json();
    const count = Math.ceil(f.size_bytes / PART);

    if (
      !Array.isArray(d.parts) ||
      d.parts.length !== count ||
      !d.parts.every((p, i) =>
        p.partNumber === i + 1 &&
        typeof p.etag === 'string' &&
        p.etag.length <= 200
      )
    ) {
      return reply({error: 'Invalid parts'}, 400);
    }

    if (f.status === 'completed') {
      return reply({success: true, id}, 201);
    }

    const claim = await env.DB.prepare(`
      UPDATE multipart_sessions
      SET state = 'finalizing'
      WHERE id = ? AND state = 'open'
    `).bind(id).run();

    if (claim.meta.changes !== 1) {
      return reply({error: 'Upload busy'}, 409);
    }

    try {

      let object = await env.VAULT.head(f.object_key);

      if (!object) {
        object = await upload.complete(d.parts);
      }

      if (object.size !== f.size_bytes) {
        throw Error('Size mismatch');
      }

      await env.DB.batch([

        env.DB.prepare(`
          UPDATE storage_files
          SET status = 'completed',
              completed_at = CURRENT_TIMESTAMP
          WHERE id = ? AND status = 'pending'
        `).bind(id),

        env.DB.prepare(`
          UPDATE multipart_sessions
          SET state = 'done'
          WHERE id = ?
        `).bind(id)

      ]);

      return reply({success: true, id}, 201);

    } catch (e) {

      await env.DB.prepare(`
        UPDATE multipart_sessions
        SET state = 'open'
        WHERE id = ? AND state = 'finalizing'
      `).bind(id).run();

      throw e;
    }
  }

  // ========================================
  // UPLOAD ABBRECHEN
  // ========================================

  if (
    method === 'DELETE' &&
    !action &&
    f.status === 'pending'
  ) {

    const claim = await env.DB.prepare(`
      UPDATE multipart_sessions
      SET state = 'aborting'
      WHERE id = ?
      AND state IN ('open', 'aborting')
    `).bind(id).run();

    if (claim.meta.changes !== 1) {
      return reply({error: 'Upload busy'}, 409);
    }

    try {
      await upload.abort();
    } catch (e) {
      if (!await env.VAULT.head(f.object_key) && !/not found|does not exist|no such upload|10024/i.test(String(e.message))) {
        throw e;
      }
    }

    await env.VAULT.delete(f.object_key);

    await env.DB.batch([

      env.DB.prepare(`
        DELETE FROM multipart_sessions
        WHERE id = ?
      `).bind(id),

      env.DB.prepare(`
        DELETE FROM storage_files
        WHERE id = ? AND status = 'pending'
      `).bind(id)

    ]);

    return reply({success: true});
  }

  return reply({error: 'Invalid upload state'}, 409);
}

// ENDE MULTIPART UPLOAD


      // ========================================
      // DIREKTUPLOAD MIT SPEICHERRESERVIERUNG
      // ========================================

      if (path === "/upload" && method === "POST") {
        const category = url.searchParams.get("category");
        const filename = url.searchParams.get("filename");
        const folder = url.searchParams.get("folder_id") || null;

        if (!folderId(folder)) {
          return reply({
            error: "Invalid folder"
          }, 400);
        }

        const length = request.headers.get("Content-Length");
        const size = Number(length);

        if (!CATEGORIES.includes(category)) {
          return reply({ error: "Invalid category" }, 400);
        }

        if (
          !filename ||
          filename.length > 255 ||
          /[/\\\x00-\x1f\x7f]/.test(filename)
        ) {
          return reply({ error: "Invalid filename" }, 400);
        }

        if (
          !length ||
          !Number.isSafeInteger(size) ||
          size <= 0 ||
          size > MAX_UPLOAD ||
          !request.body
        ) {
          return reply({
            error: "Invalid size or upload too large",
            maxBytes: MAX_UPLOAD
          }, 413);
        }

        const contentType = (
          request.headers.get("Content-Type") ||
          "application/octet-stream"
        ).slice(0, 200);

        const id = crypto.randomUUID();
        const key = `${category}/${id}`;

        // Single atomic SQL statement:
        // simultaneous uploads cannot exceed the limit.

        const reservation = await env.DB.prepare(`
          INSERT INTO storage_files (
            id, object_key, filename, category,
            size_bytes, content_type, uploaded_by,
            status, folder_id
          )
          SELECT ?, ?, ?, ?, ?, ?, ?, 'pending', ?
          FROM storage_settings
          WHERE id = 1

          AND (
            ? IS NULL OR EXISTS (
              SELECT 1
              FROM storage_folders
              WHERE id = ? AND category = ?
            )
          )

          AND limit_bytes >= ? + (
            SELECT COALESCE(SUM(size_bytes), 0)
            FROM storage_files
          )
        `).bind(
          id,
          key,
          filename,
          category,
          size,
          contentType,
          uid,
          folder,
          folder,
          folder,
          category,
          size
        ).run();

        if (reservation.meta.changes !== 1) {
          return reply({
            error: "Storage limit reached or folder missing"
          }, 409);
        }

        try {
          // Enforce the reserved byte count on the stream.

          const stream = new FixedLengthStream(size);

          const transfer = request.body.pipeTo(stream.writable);

          await Promise.all([
            transfer,
            env.VAULT.put(key, stream.readable, {
              httpMetadata: {
                contentType
              }
            })
          ]);

          await env.DB.prepare(`
            UPDATE storage_files
            SET status = 'completed',
                completed_at = CURRENT_TIMESTAMP
            WHERE id = ? AND status = 'pending'
          `).bind(id).run();

          return reply({
            success: true,
            id,
            filename,
            category,
            size
          }, 201);

        } catch {
          // Release the reservation only after R2 deletion
          // has succeeded.

          try {
            await env.VAULT.delete(key);

            await env.DB.prepare(`
              DELETE FROM storage_files
              WHERE id = ? AND status = 'pending'
            `).bind(id).run();
          } catch {
            // Keep the reservation if cleanup fails.
          }

          return reply({
            error: "Upload failed"
          }, 500);
        }
      }

      // ========================================
      // DOWNLOAD UND STREAMING
      // ========================================

      // MEDIA-THUMBNAILS: same membership gate as the original files.
      const thumbnailMatch = path.match(/^\/files\/([a-f0-9-]{36})\/thumbnail$/);
      if (thumbnailMatch) {
        const id = thumbnailMatch[1];
        const maxBytes = 256 * 1024;
        const key = "thumbnails/" + id;
        const file = await env.DB.prepare(
          "SELECT id, category, filename, content_type, uploaded_by, size_bytes FROM storage_files WHERE id=? AND status='completed'"
        ).bind(id).first();
        const isImage = file && (String(file.content_type || "").toLowerCase().startsWith("image/") ||
          /\.(jpg|jpeg|jfif|png|webp|gif|bmp|avif|heic|heif|tiff?|svg|ico|dng|raw|jxl|psd|apng|j2k|jp2|cr2|nef|arw)$/i.test(file.filename));
        if (!file || file.category !== "media" || !isImage) return reply({error:"File not found"},404);
        if (method === "GET") {
          const object = await env.VAULT.get(key);
          if (!object) return reply({error:"Thumbnail not found"},404);
          const type = object.httpMetadata?.contentType;
          if (!/^image\/(webp|jpeg|png)$/.test(type || "") || object.size > maxBytes) {
            await object.body?.cancel();
            return reply({error:"Invalid thumbnail"},404);
          }
          return new Response(object.body,{headers:{...headers,"Content-Type":type,"Content-Length":String(object.size),
            "X-Content-Type-Options":"nosniff","Content-Security-Policy":"sandbox; default-src 'none'"}});
        }
        if (method === "PUT") {
          if (!isAdmin && file.uploaded_by !== uid) return reply({error:"Access denied"},403);
          const type = (request.headers.get("Content-Type") || "").toLowerCase();
          if (!/^image\/(webp|jpeg|png)$/.test(type)) return reply({error:"Invalid thumbnail type"},415);
          const uploadLimit = Math.min(maxBytes, Number(file.size_bytes) || 0);
          if (!request.body || Number(request.headers.get("Content-Length")) > uploadLimit) return reply({error:"Thumbnail too large"},413);
          const reader = request.body.getReader(), chunks = [];
          let length = 0;
          try {
            for (;;) {
              const {done,value} = await reader.read();
              if (done) break;
              length += value.byteLength;
              if (length > uploadLimit) {await reader.cancel();return reply({error:"Thumbnail too large"},413);}
              chunks.push(value);
            }
          } finally {reader.releaseLock();}
          const data = new Uint8Array(length);
          let offset = 0;for (const chunk of chunks) {data.set(chunk,offset);offset+=chunk.byteLength;}
          const valid = type === "image/webp" ? length >= 12 && String.fromCharCode(...data.slice(0,4)) === "RIFF" && String.fromCharCode(...data.slice(8,12)) === "WEBP"
            : type === "image/jpeg" ? length >= 4 && data[0]===255 && data[1]===216 && data[length-2]===255 && data[length-1]===217
            : length >= 8 && [137,80,78,71,13,10,26,10].every((v,i)=>data[i]===v);
          if (!valid) return reply({error:"Invalid thumbnail data"},400);
          await env.VAULT.put(key,data,{httpMetadata:{contentType:type}});
          // If deletion won the race, remove the now-orphaned thumbnail.
          const stillExists = await env.DB.prepare("SELECT id FROM storage_files WHERE id=? AND status='completed'").bind(id).first();
          if (!stillExists) {await env.VAULT.delete(key);return reply({error:"File not found"},404);}
          return reply({success:true},201);
        }
        return reply({error:"Method not allowed"},405);
      }

      const fileMatch = path.match(
        /^\/files\/([a-f0-9-]{36})$/
      );

      if (fileMatch) {
        const id = fileMatch[1];

        const file = await env.DB.prepare(`
          SELECT * FROM storage_files
          WHERE id = ? AND status = 'completed'
        `).bind(id).first();

        if (!file) {
          return reply({ error: "File not found" }, 404);
        }

        if (method === "GET") {
          const range = request.headers.get("Range");
          let options = {};
          let start = 0;
          let end = file.size_bytes - 1;

          if (range) {
            const match = range.match(/^bytes=(\d*)-(\d*)$/);

            if (!match || (!match[1] && !match[2])) {
              return reply({ error: "Invalid range" }, 416);
            }

            if (!match[1]) {
              const suffix = Number(match[2]);

              if (!Number.isSafeInteger(suffix) || suffix <= 0) {
                return reply({ error: "Invalid range" }, 416);
              }

              start = Math.max(0, file.size_bytes - suffix);
            } else {
              start = Number(match[1]);

              if (match[2]) {
                end = Math.min(end, Number(match[2]));
              }
            }

            if (
              !Number.isSafeInteger(start) ||
              !Number.isSafeInteger(end) ||
              start > end ||
              start >= file.size_bytes
            ) {
              return new Response(null, {
                status: 416,
                headers: {
                  ...headers,
                  "Content-Range": `bytes */${file.size_bytes}`
                }
              });
            }

            options.range = {
              offset: start,
              length: end - start + 1
            };
          }

          const object = await env.VAULT.get(
            file.object_key, options
          );

          if (!object) {
            return reply({ error: "File missing" }, 404);
          }

          const safeType =
            /^(audio\/(mpeg|wav|x-wav|ogg|mp4|flac)|video\/(mp4|webm)|image\/(jpeg|png|webp|gif)|application\/pdf)$/i
              .test(file.content_type)
              ? file.content_type
              : "application/octet-stream";

          const inline =
            url.searchParams.get("inline") === "1" &&
            safeType !== "application/octet-stream";

          const disposition = inline
            ? "inline"
            : "attachment";

          const responseHeaders = {
            ...headers,
            "Content-Type": safeType,
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "sandbox; default-src 'none'",
            "Accept-Ranges": "bytes",
            "Content-Length": String(end - start + 1),
            "Content-Disposition":
              `${disposition}; filename*=UTF-8''${encodeURIComponent(file.filename).replace(/['()*]/g, c => "%" + c.charCodeAt(0).toString(16))}`
          };

          if (range) {
            responseHeaders["Content-Range"] =
              `bytes ${start}-${end}/${file.size_bytes}`;
          }

          return new Response(object.body, {
            status: range ? 206 : 200,
            headers: responseHeaders
          });
        }

        // ========================================
        // DATEI VERSCHIEBEN
        // ========================================

        if (method === "PUT") {
          const d = await request.json();

          if (!folderId(d.folder_id)) {
            return reply({
              error: "Invalid folder"
            }, 400);
          }

          const r = await env.DB.prepare(`
            UPDATE storage_files
            SET folder_id = ?
            WHERE id = ?
            AND status = 'completed'

            AND (
              ? IS NULL OR EXISTS (
                SELECT 1
                FROM storage_folders
                WHERE id = ?
                AND category = storage_files.category
              )
            )
          `).bind(
            d.folder_id,
            id,
            d.folder_id,
            d.folder_id
          ).run();

          return r.meta.changes === 1
            ? reply({ success: true })
            : reply({
                error: "Invalid destination"
              }, 409);
        }

        // ========================================
        // DATEI LÖSCHEN – UPLOADER ODER ADMIN
        // ========================================

        if (method === "DELETE") {
          if (!isAdmin && file.uploaded_by !== uid) {
            return reply({ error: "Access denied" }, 403);
          }

          const claim = await env.DB.prepare(`
            UPDATE storage_files
            SET status = 'deleting'
            WHERE id = ? AND status = 'completed'
          `).bind(id).run();

          if (claim.meta.changes !== 1) {
            return reply({ error: "File busy" }, 409);
          }

          await env.VAULT.delete(file.category === "media" ? [file.object_key, "thumbnails/" + id] : file.object_key);

          await env.DB.prepare(`
            DELETE FROM storage_files
            WHERE id = ? AND status = 'deleting'
          `).bind(id).run();

          return reply({ success: true });
        }
      }

      return reply({ error: "Not found" }, 404);

    } catch (error) {
      console.error("Vault operation failed", error.message);

      return reply({
        error: "Internal server error"
      }, 500);
    }
  }
};
