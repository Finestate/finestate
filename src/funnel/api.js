import { supabase } from "../lib/supabaseClient.js";

// Every Funnel call goes to the one route, /api/funnel?do=..., signed with the login.
// Given a body it posts, otherwise it reads.
export async function funnel(job, body, { params = {}, keepalive = false } = {}) {
  const { data } = await supabase.auth.getSession();
  const query = new URLSearchParams({ do: job, ...params });
  return fetch(`/api/funnel?${query}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      Authorization: `Bearer ${data?.session?.access_token || ""}`,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    keepalive,
  });
}

// The answer itself, or an error that says what went wrong.
export async function ask(job, body, options) {
  const response = await funnel(job, body, options);
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || "The server did not answer");
  return data;
}
