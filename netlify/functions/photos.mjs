import { getDatabase } from "@netlify/database";
import { getStore } from "@netlify/blobs";
import { verifySession } from "./_session.mjs";

const database = () => getDatabase();
const photoStore = () => getStore("photo-albums");
const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

export default async (request) => {
  if (!verifySession(request)) {
    return json({ error: "Необхідно увійти" }, 401);
  }

  const db = database();
  const blobs = photoStore();
  const url = new URL(request.url);
  const albumId = url.searchParams.get("albumId");
  const photoId = url.searchParams.get("id");

  if (request.method === "GET" && albumId && photoId) {
    const rows = await db.sql`
      SELECT id, name, content_type
      FROM photos
      WHERE id = ${photoId} AND album_id = ${albumId}
    `;
    if (!rows.length) return json({ error: "Фото не знайдено" }, 404);

    const image = await blobs.get(`photo:${photoId}`, { type: "arrayBuffer" });
    if (!image) return json({ error: "Файл фото не знайдено у сховищі" }, 404);
    return new Response(image, {
      headers: {
        "Content-Type": rows[0].content_type,
        "Cache-Control": "private, max-age=3600"
      }
    });
  }

  if (request.method === "GET") {
    if (!albumId) return json({ error: "Не вказано альбом" }, 400);
    const rows = await db.sql`
      SELECT id, name, content_type, created_at, updated_at
      FROM photos
      WHERE album_id = ${albumId}
      ORDER BY created_at DESC
    `;
    return json(rows.map(toPhoto));
  }

  if (request.method === "POST") {
    if (!albumId) return json({ error: "Не вказано альбом" }, 400);
    const exists = await db.sql`SELECT id FROM albums WHERE id = ${albumId}`;
    if (!exists.length) return json({ error: "Альбом не знайдено" }, 404);

    const file = await readPhoto(request);
    if (file instanceof Response) return file;
    const id = crypto.randomUUID();

    await blobs.set(`photo:${id}`, await file.arrayBuffer());
    try {
      const rows = await db.sql`
        INSERT INTO photos (id, album_id, name, content_type)
        VALUES (${id}, ${albumId}, ${file.name.slice(0, 255)}, ${file.type})
        RETURNING id, name, content_type, created_at, updated_at
      `;
      return json(toPhoto(rows[0]), 201);
    } catch (error) {
      try {
        await blobs.delete(`photo:${id}`);
      } catch (cleanupError) {
        console.error("Could not remove an orphaned photo blob", cleanupError);
      }
      throw error;
    }
  }

  if (request.method === "PUT") {
    if (!albumId || !photoId) return json({ error: "Не вказано фото" }, 400);
    const existing = await db.sql`
      SELECT id FROM photos
      WHERE id = ${photoId} AND album_id = ${albumId}
    `;
    if (!existing.length) return json({ error: "Фото не знайдено" }, 404);

    const file = await readPhoto(request);
    if (file instanceof Response) return file;

    await blobs.set(`photo:${photoId}`, await file.arrayBuffer());
    const rows = await db.sql`
      UPDATE photos
      SET name = ${file.name.slice(0, 255)},
          content_type = ${file.type},
          updated_at = NOW()
      WHERE id = ${photoId} AND album_id = ${albumId}
      RETURNING id, name, content_type, created_at, updated_at
    `;
    return json(toPhoto(rows[0]));
  }

  if (request.method === "DELETE") {
    if (!albumId || !photoId) return json({ error: "Не вказано фото" }, 400);
    const rows = await db.sql`
      DELETE FROM photos
      WHERE id = ${photoId} AND album_id = ${albumId}
      RETURNING id
    `;
    if (!rows.length) return json({ error: "Фото не знайдено" }, 404);
    await blobs.delete(`photo:${photoId}`);
    return json({ ok: true });
  }

  return json({ error: "Метод не підтримується" }, 405);
};

export const config = { path: "/api/photos" };

function toPhoto(row) {
  return {
    id: row.id,
    name: row.name,
    type: row.content_type,
    createdAt: new Date(row.created_at).getTime(),
    updatedAt: row.updated_at ? new Date(row.updated_at).getTime() : null
  };
}

async function readPhoto(request) {
  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "Невірний формат запиту" }, 400);
  }

  const file = form.get("photo");
  if (!(file instanceof File)) return json({ error: "Файл не передано" }, 400);
  if (!allowedTypes.has(file.type)) return json({ error: "Дозволені JPEG, PNG або WebP" }, 400);
  if (file.size > 8 * 1024 * 1024) return json({ error: "Максимальний розмір фото 8 МБ" }, 400);
  return file;
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}
