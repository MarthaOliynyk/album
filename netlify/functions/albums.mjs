import { getDatabase } from "@netlify/database";
import { getStore } from "@netlify/blobs";
import { verifySession } from "./_session.mjs";

const database = () => getDatabase();
const photoStore = () => getStore("photo-albums");

export default async (request) => {
  if (!verifySession(request)) {
    return json({ error: "Необхідно увійти" }, 401);
  }

  const db = database();
  const url = new URL(request.url);
  const id = url.searchParams.get("id");

  if (request.method === "GET") {
    const rows = await db.sql`
      SELECT id, name, created_at
      FROM albums
      ORDER BY created_at DESC
    `;
    return json(rows.map(toAlbum));
  }

  if (request.method === "POST") {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    const name = cleanName(body.name);
    if (!name) return json({ error: "Вкажіть назву альбома" }, 400);

    const rows = await db.sql`
      INSERT INTO albums (id, name)
      VALUES (${crypto.randomUUID()}, ${name})
      RETURNING id, name, created_at
    `;
    return json(toAlbum(rows[0]), 201);
  }

  if (request.method === "PATCH") {
    if (!id) return json({ error: "Не вказано альбом" }, 400);
    const body = await readJson(request);
    if (body instanceof Response) return body;
    const name = cleanName(body.name);
    if (!name) return json({ error: "Вкажіть назву альбома" }, 400);

    const rows = await db.sql`
      UPDATE albums
      SET name = ${name}
      WHERE id = ${id}
      RETURNING id, name, created_at
    `;
    if (!rows.length) return json({ error: "Альбом не знайдено" }, 404);
    return json(toAlbum(rows[0]));
  }

  if (request.method === "DELETE") {
    if (!id) return json({ error: "Не вказано альбом" }, 400);
    const rows = await db.sql`
      SELECT id
      FROM photos
      WHERE album_id = ${id}
    `;
    const deleted = await db.sql`
      DELETE FROM albums
      WHERE id = ${id}
      RETURNING id
    `;
    if (!deleted.length) return json({ error: "Альбом не знайдено" }, 404);

    const blobs = photoStore();
    for (const photo of rows) {
      await blobs.delete(`photo:${photo.id}`);
    }
    return json({ ok: true });
  }

  return json({ error: "Метод не підтримується" }, 405);
};

export const config = { path: "/api/albums" };

function toAlbum(row) {
  return {
    id: row.id,
    name: row.name,
    createdAt: new Date(row.created_at).getTime()
  };
}

function cleanName(value) {
  return typeof value === "string" ? value.trim().slice(0, 80) : "";
}

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return json({ error: "Невірний формат запиту" }, 400);
  }
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}
