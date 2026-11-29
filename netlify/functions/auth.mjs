import { createSession, sessionCookie } from "./_session.mjs";

export default async (request) => {
  const url = new URL(request.url);
  const action = url.pathname.split("/").pop();

  if (request.method === "POST" && action === "login") {
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Невірний формат запиту" }, 400);
    }

    if (!process.env.ADMIN_PASSWORD) {
      return json({ error: "Пароль не налаштовано в середовищі" }, 500);
    }

    if (body.password !== process.env.ADMIN_PASSWORD) {
      return json({ error: "Невірний пароль" }, 401);
    }

    return json({ ok: true }, 200, {
      "Set-Cookie": sessionCookie(request, createSession())
    });
  }

  if (request.method === "POST" && action === "logout") {
    return json({ ok: true }, 200, {
      "Set-Cookie": sessionCookie(request)
    });
  }

  return json({ error: "Метод не підтримується" }, 405);
};

export const config = { path: "/api/auth/:action" };

function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers }
  });
}
